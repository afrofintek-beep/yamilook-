import { useRef, useCallback, useEffect } from "react";
import { getSharedAudioContext } from "@/lib/audio-context";
import { StudioMediaAudio, type StudioAudio } from "@/lib/studio-media-audio";
import type { StudioMixer } from "@/lib/studio-mixer";
import { CallRecordingInputs } from "@/lib/call-recording-inputs";

// Records the whole call: composites every video tile onto a canvas and mixes
// all audio tracks (local mic + each remote) via Web Audio, then records the
// combined stream with MediaRecorder. stop() resolves with the final webm Blob.
// Fully defensive — a failure to start just means no recording, never a crash.

interface RecorderState {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  inputs: CallRecordingInputs;
  mediaAudio: StudioMediaAudio;
  mix?: ReturnType<StudioMixer['connect']>;
  audioCtx: AudioContext;
  dest: MediaStreamAudioDestinationNode;
  recorder: MediaRecorder;
  chunks: BlobPart[];
  progressive: boolean;
  raf: number;
  combined: MediaStream;
}

export function pickMimeType(audioOnly = false): string | undefined {
  const candidates = audioOnly ? ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"] : [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  for (const t of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) return t;
  }
  return undefined;
}

export function useCallRecorder(composition?: { current: {
  portrait: boolean; mixer?:StudioMixer; audio?: StudioAudio | null; draw: (ctx: CanvasRenderingContext2D, videos: HTMLVideoElement[]) => void;
} }) {
  const stateRef = useRef<RecorderState | null>(null);
  const stoppingRef = useRef<Promise<Blob | null> | null>(null);

  const start = useCallback((localStream: MediaStream | null, remoteStreams: Map<string, MediaStream>, localScreen: MediaStream | null = null, remoteScreens: Map<string, MediaStream> = new Map(), groupVideo = false,
    checkpoint?: (chunk: Blob) => void): boolean => {
    if (stateRef.current || stoppingRef.current || typeof MediaRecorder === "undefined") return false;
    let allocatedStream: MediaStream | null = null;
    let allocatedInputs: CallRecordingInputs | null = null;
    let mix:RecorderState['mix'];
    let allocatedMedia: StudioMediaAudio | null = null;
    try {
      const streams: MediaStream[] = [];
      if (localStream) streams.push(localStream);
      for (const s of remoteStreams.values()) streams.push(s);
      if (streams.length === 0) return false;

      const layout = groupVideo ? composition : undefined;
      const portrait = layout?.current.portrait;
      const W = portrait ? 720 : 1280, H = portrait ? 1280 : 720;
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;

      // audio mixing
      // Reuse the context unlocked by the call/user tap. A fresh context created
      // after asynchronous consent can remain suspended on iOS and record silence.
      const audioCtx = getSharedAudioContext();
      if (audioCtx.state !== "running") return false;
      const dest = audioCtx.createMediaStreamDestination();
      mix=composition?.current.mixer?.connect(audioCtx,dest,remoteStreams.keys());
      const mediaAudio = new StudioMediaAudio(audioCtx,mix?.media??dest);
      allocatedMedia=mediaAudio;
      const inputs = new CallRecordingInputs(audioCtx, dest, remoteStreams.keys(),mix?.channel);
      allocatedInputs = inputs;
      inputs.sync(localStream, remoteStreams, localScreen, remoteScreens);

      // grid layout
      const drawFrame = () => {
        const active = inputs.videos.filter((v) => v.readyState >= 2 && v.videoWidth > 0);
        if (layout) {
          const st = stateRef.current;
          if (st) st.raf = requestAnimationFrame(drawFrame);
          mediaAudio.sync(st?.recorder.state === 'recording' ? layout.current.audio ?? null : null);
          layout.current.draw(ctx, active);
          return;
        }
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        const n = Math.max(1, active.length);
        const cols = Math.ceil(Math.sqrt(n));
        const rows = Math.ceil(n / cols);
        const cw = W / cols, ch = H / rows;
        active.forEach((v, i) => {
          const cx = (i % cols) * cw;
          const cy = Math.floor(i / cols) * ch;
          // cover-fit
          const scale = (groupVideo ? Math.min : Math.max)(cw / v.videoWidth, ch / v.videoHeight);
          const dw = v.videoWidth * scale, dh = v.videoHeight * scale;
          ctx.drawImage(v, cx + (cw - dw) / 2, cy + (ch - dh) / 2, dw, dh);
        });
        const st = stateRef.current;
        if (st) st.raf = requestAnimationFrame(drawFrame);
      };

      const canvasStream = groupVideo || inputs.videos.length ? canvas.captureStream(30) : new MediaStream();
      const combined = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      allocatedStream = combined;
      const chunks: BlobPart[] = [];
      const audioOnly = combined.getVideoTracks().length === 0;
      const preferred = audioOnly ? "audio/mp4" : "video/mp4";
      const mimeType = checkpoint && MediaRecorder.isTypeSupported(preferred) ? preferred : pickMimeType(audioOnly);
      const options = mimeType ? { mimeType } : undefined;
      let recorder: MediaRecorder;
      if (checkpoint && !audioOnly) {
        // Some MP4 encoders only release a playable fragment at a keyframe.
        const frequentFrames = { ...options, videoKeyFrameIntervalDuration: 2000 };
        try { recorder = new MediaRecorder(combined, frequentFrames); }
        catch { recorder = new MediaRecorder(combined, options); }
      } else {
        recorder = new MediaRecorder(combined, options);
      }
      recorder.ondataavailable = (e) => {
        if (!e.data?.size) return;
        chunks.push(e.data);
        checkpoint?.(e.data);
      };
      // Short slices also make fragmented MP4 yield media beyond its initial header.
      recorder.start(1000);

      stateRef.current = { canvas, ctx, inputs, mix, mediaAudio, audioCtx, dest, recorder, chunks, progressive: !!checkpoint, raf: 0, combined };
      stateRef.current.raf = requestAnimationFrame(drawFrame);
      return true;
    } catch (e) {
      allocatedMedia?.dispose();
      allocatedInputs?.dispose();
      mix?.dispose();
      allocatedStream?.getTracks().forEach(t => t.stop());
      console.error("[rec] failed to start:", e);
      return false;
    }
  }, [composition]);

  const stop = useCallback((): Promise<Blob | null> => {
    if (stoppingRef.current) return stoppingRef.current;
    if (!stateRef.current) return Promise.resolve(null);
    const stopping = new Promise<Blob | null>((resolve) => {
      const st = stateRef.current;
      if (!st) { resolve(null); return; }
      let finished = false;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        cancelAnimationFrame(st.raf);
        st.mediaAudio.dispose();
        st.inputs.dispose();
        st.mix?.dispose();
        st.combined.getTracks().forEach(t => t.stop());
        st.dest.disconnect(); // Shared call AudioContext must remain running.
        const blob = st.chunks.length ? new Blob(st.chunks, { type: st.recorder.mimeType || (st.chunks[0] instanceof Blob ? st.chunks[0].type : "") }) : null;
        stateRef.current = null;
        resolve(blob);
      };
      if (st.recorder.state !== "inactive") {
        st.recorder.onstop = finish;
        // Errors can precede final dataavailable and stop. Keep the timeout as fallback.
        st.recorder.onerror = st.progressive ? null : finish;
        // Allow delayed Safari dataavailable delivery before releasing the encoder.
        timeout = setTimeout(finish, 30000);
        try { st.recorder.stop(); } catch { finish(); }
      } else {
        finish();
      }
    });
    stoppingRef.current = stopping.finally(() => { stoppingRef.current = null; });
    return stoppingRef.current;
  }, []);

  useEffect(() => () => { void stop(); }, [stop]);

  const pause = useCallback((paused: boolean) => {
    const st = stateRef.current;
    if (!st) return false;
    try {
      if (paused) { st.mediaAudio.dispose(); st.recorder.pause(); } else st.recorder.resume();
      st.mix?.pause(paused);
      return st.recorder.state === (paused ? "paused" : "recording");
    } catch { return false; }
  }, []);

  const update = useCallback((local: MediaStream | null, remote: Map<string, MediaStream>,
    localScreen: MediaStream | null = null, remoteScreens: Map<string, MediaStream> = new Map()): boolean => {
    const st = stateRef.current;
    if (!st || stoppingRef.current) return true;
    if (st.recorder.state === "inactive" || st.audioCtx.state !== "running") return false;
    try { st.inputs.sync(local, remote, localScreen, remoteScreens); return true; }
    catch { return false; }
  }, []);

  return { start, stop, pause, update };
}
