import { Track, type Room } from 'livekit-client';

// Publish only pixels from the chosen item. Never send the original or its EXIF data.
export async function present(room: Room, file: File, signal: AbortSignal, ended: () => void) {
  if (!/^(image\/(jpeg|png|webp|heic|heif)|video\/(mp4|webm|quicktime))$/.test(file.type)) throw Error('format');
  const video = file.type.startsWith('video/');
  const source = video ? document.createElement('video') : new Image();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx || !canvas.captureStream) throw Error('canvas');
  const url = URL.createObjectURL(file);
  let track: MediaStreamTrack | undefined;
  let frame: number | undefined;
  const local = room.localParticipant;
  const clear = () => {
    clearInterval(frame);
    if (track) {
      track.stop();
      void local.unpublishTrack(track).catch(() => {});
    }
    if (source instanceof HTMLVideoElement) {
      source.onended = null;
      source.onerror = null;
      source.pause();
      source.removeAttribute('src');
      source.load();
    }
    URL.revokeObjectURL(url);
  };
  signal.addEventListener('abort', clear, { once: true });
  try {
    if (source instanceof HTMLVideoElement) {
      source.muted = true;
      source.playsInline = true;
      source.src = url;
      source.onended = ended;
      source.onerror = ended;
      await source.play();
    } else {
      source.src = url;
      await source.decode();
    }
    signal.throwIfAborted();
    const [w, h] = source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.naturalWidth, source.naturalHeight];
    if (!w || !h) throw Error('dimensions');
    const scale = Math.min(1, 1280 / Math.max(w,h));
    canvas.width = Math.max(2, 2 * Math.round(w * scale / 2));
    canvas.height = Math.max(2, 2 * Math.round(h * scale / 2));
    const paint = () => ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    paint();
    track = canvas.captureStream(video ? 20 : 2).getVideoTracks()[0];
    if (!track) throw Error('capture');
    frame = window.setInterval(paint, video ? 50 : 500);
    const pub = await local.publishTrack(track, { source: Track.Source.ScreenShare, simulcast: false });
    if (signal.aborted && pub.track) await local.unpublishTrack(pub.track);
  } catch (error) {
    if (!signal.aborted) { signal.removeEventListener('abort', clear); clear(); }
    throw error;
  }
}
