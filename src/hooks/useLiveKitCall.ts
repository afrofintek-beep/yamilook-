import { useCallCaptureAlerts } from './useCallCaptureAlerts';
import { uiText } from '@/i18n/ui-copy';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room, Participant } from 'livekit-client';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { useCallLifecycle } from './webrtc/useCallLifecycle';
import { watchCallTermination } from './webrtc/call-termination';
import { INITIAL_STATE, type CallState } from './webrtc/types';
import { VirtualBackgroundProcessor, DEFAULT_EFFECTS, effectsActive, type BgMode, type EffectsConfig } from '@/lib/virtualBackground';
import { reconcileCallStream } from '@/lib/call-media';
import { callOutcomeMessage } from '@/lib/call-feedback';
import { callSetupFailure } from '@/lib/call-setup-failure';
import { toast } from '@/hooks/use-toast';
import { holdCallUpdates } from '@/lib/call-update-guard';
import { reconcileDirectCalls } from '@/lib/direct-call-reconciliation';

function cameraMessage(error: unknown) {
  const name = (error as Error | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return uiText("Acesso à câmara bloqueado. Verifica a permissão da câmara nas definições da aplicação.");
  if (name === 'NotReadableError' || name === 'AbortError')
    return uiText("Não foi possível abrir a câmara. Fecha outras aplicações que a estejam a usar e tenta novamente.");
  return uiText("A chamada continua por voz. Podes voltar a ligar a câmara.");
}

async function enableCamera(room: Room, active: () => boolean) {
  const local = room.localParticipant;
  try {
    await local.setCameraEnabled(true);
  } catch (error) {
    const name = (error as Error | null)?.name;
    if (!name || !['OverconstrainedError', 'NotReadableError', 'AbortError', 'NotSupportedError', 'OperationError'].includes(name)) throw error;
    await new Promise(resolve => setTimeout(resolve, 350));
    if (!active() || local.isCameraEnabled) return;
    await local.setCameraEnabled(true, {
      resolution: { width: 320, height: 240, frameRate: 15 },
      facingMode: 'user',
    }, { simulcast: false });
  }
}

// Parallel setup tasks must retain their own failure stage.
class CallSetupError extends Error {
  constructor(readonly stage: string, readonly originalError: unknown) {
    super(originalError instanceof Error ? originalError.message : 'Não foi possível estabelecer a chamada.');
  }
}
async function setupStep<T>(stage: string, task: () => Promise<T>): Promise<T> {
  try { return await task(); }
  catch (error) { throw new CallSetupError(stage, error); }
}
function setupFailure(stage: string, error: unknown) {
  return error instanceof CallSetupError
    ? callSetupFailure(error.stage, error.originalError)
    : callSetupFailure(stage, error);
}

/** LiveKit owns transport, ICE/TURN, congestion control and reconnection.
 * The existing authenticated call rows still own invitations, history and hangup.
 * A room connection alone is never reported as a connected two-person call.
 */
export function useLiveKitCall() {
  const { user, profile } = useAuth();
  const [state, setState] = useState<CallState>({ ...INITIAL_STATE });
  const parked = useRef<{ mic: boolean; camera: boolean } | null>(null);
  const streams = useRef(new Map<string, MediaStream>());
  const roomRef = useRef<Room | null>(null);
  useCallCaptureAlerts(roomRef.current, state.callStatus === 'connected', !!state.callId && window.location.pathname.endsWith('/call/' + state.callId) && !parked.current);
  const changingCamera = useRef<Room | null>(null);
  const sdkRef = useRef<typeof import('livekit-client')>();
  const callRef = useRef<string | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  const microphoneRef = useRef<MediaStreamTrack | null>(null);
  const microphonePublished = useRef(false);
  const setupStage = useRef('microphone');
  const deadline = useRef<ReturnType<typeof setTimeout>>();
  const peerDeadline = useRef<ReturnType<typeof setTimeout>>();
  const releaseUpdate = useRef<(() => void) | null>(null);
  const processor = useRef<VirtualBackgroundProcessor | null>(null);
  const rawCamera = useRef<MediaStreamTrack | null>(null);
  const effects = useRef<EffectsConfig>({ ...DEFAULT_EFFECTS });
  const lifecycle = useCallLifecycle({
    onCallStarted: () => {}, onCallEnded: () => releaseRef.current(),
    onCallFailed: () => releaseRef.current(), onRingTimeout: () => {},
  });
  const lifecycleRef = useRef(lifecycle);
  lifecycleRef.current = lifecycle;
  const releaseRef = useRef<() => void>(() => {});

  const release = useCallback(() => {
    parked.current = null;
    generation.current++;
    streams.current.clear();
    callRef.current = null;
    busy.current = false;
    clearTimeout(deadline.current);
    clearTimeout(peerDeadline.current);
    lifecycleRef.current.clearRingTimeout();
    processor.current?.stop();
    processor.current = null;
    rawCamera.current?.stop();
    rawCamera.current = null;
    microphoneRef.current?.stop();
    microphoneRef.current = null;
    microphonePublished.current = false;
    effects.current = { ...DEFAULT_EFFECTS };
    const room = roomRef.current;
    roomRef.current = null;
    changingCamera.current = null;
    // Stop hardware synchronously, even if disconnect/network never completes.
    room?.localParticipant.trackPublications.forEach(p => p.track?.stop());
    room?.removeAllListeners();
    void room?.disconnect();
    releaseUpdate.current?.(); releaseUpdate.current = null;
    setState({ ...INITIAL_STATE, remoteStreams: new Map(), callStatus: 'ended' });
  }, []);
  releaseRef.current = release;

  const fail = useCallback((message: string, reason = 'transport_failed') => {
    const id = callRef.current;
    release();
    setState(s => ({ ...s, callStatus: 'failed', lastError: message }));
    if (id) void supabase.from('calls').update({ status: 'failed', ended_at: new Date().toISOString(), end_reason: reason })
      .eq('id', id).in('status', ['ringing', 'connecting', 'ongoing']).then(({ error }) => {
        if (error) console.error('[LiveKitCall] Persist failure:', error.message);
      });
  }, [release]);

  const prepareMicrophone = useCallback(async (epoch: number) => {
    setupStage.current = 'microphone';
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false,
    });
    if (generation.current !== epoch) {
      stream.getTracks().forEach(track => track.stop());
      throw new Error(uiText("Chamada cancelada."));
    }
    const microphone = stream.getAudioTracks()[0];
    if (!microphone) {
      stream.getTracks().forEach(track => track.stop());
      throw new DOMException('Microfone indisponível.', 'NotFoundError');
    }
    microphoneRef.current = microphone;
  }, []);

  const refresh = useCallback((room: Room) => {
    if (roomRef.current !== room) return;
    const { Track, ConnectionState } = sdkRef.current!;
    const used = new Set<string>();
    const streamFor = (key: string, p: Participant, screen = false) => {
      used.add(key);
      const tracks = [...p.trackPublications.values()]
        .filter(pub => pub.track && !pub.isMuted && (screen
          ? pub.source === Track.Source.ScreenShare
          : pub.source !== Track.Source.ScreenShare))
        .map(pub => pub.track!);
      const stream = reconcileCallStream(streams.current.get(key), tracks);
      streams.current.set(key, stream);
      return stream;
    };
    const remote = new Map<string, MediaStream>();
    const remoteScreens = new Map<string, MediaStream>();
    room.remoteParticipants.forEach(p => {
      const stream = streamFor(`remote:${p.identity}`, p);
      if (parked.current) stream.getAudioTracks().forEach(track => { track.enabled = false; });
      remote.set(p.identity, stream);
      const screen = streamFor(`screen:${p.identity}`, p, true);
      if (screen.getVideoTracks().length) remoteScreens.set(p.identity, screen);
    });
    const local = room.localParticipant;
    const localStream = streamFor('local', local);
    const localScreen = streamFor('local-screen', local, true);
    for (const key of streams.current.keys()) if (!used.has(key)) streams.current.delete(key);
    setState(s => ({ ...s, localStream, remoteStreams: remote, remoteScreenStreams: remoteScreens,
      isMuted: !local.isMicrophoneEnabled, isVideoEnabled: local.isCameraEnabled,
      isScreenSharing: local.isScreenShareEnabled,
      screenStream: localScreen.getVideoTracks().length ? localScreen : null,
    }));
    const peerHasMedia = [...room.remoteParticipants.values()].some(p =>
      [...p.trackPublications.values()].some(pub => pub.isSubscribed && pub.track));
    if (peerHasMedia && microphonePublished.current && room.state === ConnectionState.Connected) {
      clearTimeout(deadline.current);
      clearTimeout(peerDeadline.current);
      lifecycleRef.current.clearRingTimeout();
      setState(s => ({ ...s, callStatus: 'connected', connectionState: 'connected', lastError: null }));
    }
  }, []);

  const connectRoom = useCallback(async (id: string, type: 'voice' | 'video', target: string, initiator: boolean, epoch: number) => {
    const [data, sdk] = await Promise.all([
      setupStep('token', async () => {
        const { data, error } = await supabase.functions.invoke('generate-livekit-token', {
          body: { roomName: `call-${id}`, participantName: profile?.display_name || 'Utilizador', participantIdentity: user!.id },
          timeout: 15_000,
        });
        if (error || !data?.token || !data?.url) throw new Error(uiText("Não foi possível obter acesso seguro à chamada."));
        return data;
      }),
      setupStep('sdk', () => import('livekit-client')),
    ]);
    if (generation.current !== epoch) throw new Error(uiText("Chamada cancelada."));
    sdkRef.current = sdk;
    const { Room, RoomEvent } = sdk;
    const room = new Room({ adaptiveStream: true, dynacast: true,
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      videoCaptureDefaults: { resolution: { width: 640, height: 360, frameRate: 24 }, facingMode: 'user' },
      publishDefaults: { simulcast: true, dtx: true, red: true },
    });
    roomRef.current = room;
    const sync = () => refresh(room);
    room.on(RoomEvent.TrackSubscribed, sync).on(RoomEvent.TrackUnsubscribed, sync)
      .on(RoomEvent.TrackMuted, sync).on(RoomEvent.TrackUnmuted, sync)
      .on(RoomEvent.LocalTrackPublished, sync).on(RoomEvent.LocalTrackUnpublished, sync)
      .on(RoomEvent.DataReceived, (payload, peer, _kind, topic) => {
        if (peer?.identity !== target || topic !== 'call-presence' || payload.length !== 2) return;
        const [field, value] = payload;
        if (field === 1) setState(s => ({ ...s, peerOnHold: value === 1 }));
        if (field === 2) setState(s => ({ ...s, peerAudioInterrupted: value === 1 }));
      })
      .on(RoomEvent.ParticipantConnected, sync)
      .on(RoomEvent.ParticipantDisconnected, () => {
        sync();
        if (room.remoteParticipants.size === 0) {
          setState(s => ({ ...s, callStatus: 'connecting', connectionState: 'disconnected', lastError: 'A aguardar o regresso do outro participante…' }));
          clearTimeout(peerDeadline.current);
          peerDeadline.current = setTimeout(() => { if (roomRef.current === room && room.remoteParticipants.size === 0) fail('O outro participante perdeu a ligação.'); }, 45_000);
        }
      })
      .on(RoomEvent.Reconnecting, () => {
        setState(s => ({ ...s, callStatus: 'connecting', connectionState: 'disconnected', lastError: 'A restabelecer a ligação…' }));
      })
      .on(RoomEvent.Reconnected, sync)
      .on(RoomEvent.Disconnected, () => { if (roomRef.current === room) fail('A ligação foi interrompida. Tenta novamente.'); });
    setState(s => ({ ...s, callId: id, callType: type, targetUserId: target, isInitiator: initiator,
      callStatus: initiator ? 'ringing' : 'connecting', connectionState: 'connecting', lastError: null }));
    deadline.current = setTimeout(async () => {
      if (roomRef.current !== room) return;
      if (!initiator) { fail('Não foi possível estabelecer a chamada.'); return; }
      const { data: ended, error: timeoutError } = await supabase.rpc('finish_direct_call', { p_call_id: id, p_outcome: 'no_answer' });
      if (roomRef.current !== room) return;
      if (timeoutError) { fail('Não foi possível confirmar a resposta. Tenta novamente.'); return; }
      if (ended) { releaseRef.current(); setState(s => ({ ...s, lastError: 'Sem resposta.' })); return; }
      if ([...room.remoteParticipants.values()].some(p =>
        [...p.trackPublications.values()].some(pub => pub.isSubscribed && pub.track))) { refresh(room); return; }
      // An answer may have won the timeout race without delivering media yet.
      // Give media a separate bounded deadline instead of waiting indefinitely.
      setState(s => ({ ...s, callStatus: 'connecting', lastError: 'A aguardar áudio e vídeo do outro participante…' }));
      deadline.current = setTimeout(() => {
        if (roomRef.current === room) fail('Não foi possível receber áudio ou vídeo. Tenta novamente.', 'media_timeout');
      }, 30_000);
    }, 60_000);
    await setupStep('room_connect', () => room.connect(data.url, data.token));
    if (roomRef.current !== room || generation.current !== epoch) { await room.disconnect(); throw new Error(uiText("Chamada cancelada.")); }
    return room;
  }, [user, profile?.display_name, refresh, fail]);

  const startCamera = useCallback(async (room: Room, epoch: number) => {
    if (parked.current || changingCamera.current === room) return;
    changingCamera.current = room;
    setState(s => ({ ...s, isCameraChanging: true }));
    const active = () => roomRef.current === room && generation.current === epoch && !parked.current;
    try {
      await enableCamera(room, active);
      if (roomRef.current === room && parked.current && room.localParticipant.isCameraEnabled)
        await room.localParticipant.setCameraEnabled(false);
    } catch (error) {
      if (active()) {
        toast({ title: uiText("Câmara indisponível"), description: cameraMessage(error) });
      }
    } finally {
      if (changingCamera.current === room) {
        changingCamera.current = null;
        setState(s => ({ ...s, isCameraChanging: false }));
      }
    }
    // Permission may resolve after hangup or after a different call has started.
    if (roomRef.current !== room || generation.current !== epoch) {
      room.localParticipant.trackPublications.forEach(p => p.track?.stop());
      await room.disconnect().catch(() => {});
      return;
    }
    refresh(room);
  }, [refresh]);

  const connect = useCallback(async (id: string, type: 'voice' | 'video', target: string, initiator: boolean, epoch: number, microphoneReady: Promise<void>) => {
    const [room] = await Promise.all([
      connectRoom(id, type, target, initiator, epoch),
      microphoneReady,
    ]);
    if (roomRef.current !== room || generation.current !== epoch) throw new Error(uiText("Chamada cancelada."));
    setupStage.current = 'microphone_publish';
    const microphone = microphoneRef.current;
    if (!microphone || microphone.readyState === 'ended') throw new DOMException('Microfone indisponível.', 'NotReadableError');
    // Publish the already authorised track; do not capture a second microphone.
    await room.localParticipant.publishTrack(microphone, { source: sdkRef.current!.Track.Source.Microphone });
    if (roomRef.current !== room || generation.current !== epoch) {
      room.localParticipant.trackPublications.forEach(p => p.track?.stop());
      await room.disconnect(); throw new Error(uiText("Chamada cancelada."));
    }
    microphonePublished.current = true;
    refresh(room);
    // Audio and acceptance must not wait for camera permission or publication.
    if (type === 'video') void startCamera(room, epoch);
  }, [connectRoom, refresh, startCamera]);

  const initiateCall = useCallback(async (target: string, type: 'voice' | 'video', conversationId?: string) => {
    if (!user || !target || target === user.id) throw new Error(uiText("Selecciona outro contacto para iniciar a chamada."));
    if (busy.current || roomRef.current) throw new Error(uiText("Já existe uma chamada em curso."));
    busy.current = true;
    releaseUpdate.current = holdCallUpdates();
    const epoch = ++generation.current;
    let id: string | null = null;
    setState(s => ({ ...s, callStatus: 'initiating', isInitiator: true, callType: type, targetUserId: target, lastError: null }));
    try {
      // Nothing is announced to the recipient while the caller is deciding on permission.
      await prepareMicrophone(epoch);
      setupStage.current = 'create';
      id = await lifecycleRef.current.createCallInDB(target, type, conversationId, 'livekit');
      if (generation.current !== epoch) {
        await supabase.rpc('finish_direct_call', { p_call_id: id, p_outcome: 'cancelled' });
        throw new Error(uiText("Chamada cancelada."));
      }
      callRef.current = id;
      await connect(id, type, target, true, epoch, Promise.resolve());
      return id;
    } catch (e) {
      if (generation.current === epoch) { const failure = setupFailure(setupStage.current, e); fail(failure.message, failure.reason); }
      throw e instanceof CallSetupError ? e.originalError : e;
    } finally { if (generation.current === epoch) busy.current = false; }
  }, [user, connect, fail, prepareMicrophone]);

  const answerCall = useCallback(async (id: string, type: 'voice' | 'video', target: string, heldId?: string) => {
    if (!user) throw new Error(uiText("Inicia sessão."));
    if (busy.current || roomRef.current) throw new Error(uiText("Já existe uma chamada em curso."));
    busy.current = true;
    releaseUpdate.current = holdCallUpdates();
    const epoch = ++generation.current;
    try {
      setupStage.current = 'claim';
      const { data: claimed, error: claimError } = heldId ? await supabase.rpc('claim_waiting_livekit_call', { p_call_id: id, p_held_id: heldId }) : await supabase.rpc('claim_direct_call', { p_call_id: id });
      if (generation.current !== epoch) {
        if (claimed) await supabase.rpc('finish_direct_call', { p_call_id: id, p_outcome: 'completed' });
        return;
      }
      if (claimError || !claimed) throw new Error(uiText("A chamada já terminou ou foi atendida noutro dispositivo."));
      callRef.current = id;
      // Claim first so a second device cannot open media for an answered call.
      // Then overlap permission/device setup with token, SDK and room connection.
      await connect(id, type, target, false, epoch,
        setupStep('microphone', () => prepareMicrophone(epoch)));
      if (generation.current !== epoch) return;
      setupStage.current = 'accept';
      // Only persist acceptance after the transport and local microphone are ready.
      const { data: accepted, error: acceptError } = await supabase.from('calls')
        .update({ status: 'ongoing', started_at: new Date().toISOString() })
        .eq('id', id).eq('status', 'connecting').select('id').maybeSingle();
      if (acceptError || !accepted) throw new Error(uiText("A chamada já terminou ou não pode ser atendida."));
      if (generation.current !== epoch) return;
      const { data: joined, error: joinError } = await supabase.from('call_participants')
        .update({ status: 'connected', joined_at: new Date().toISOString() })
        .eq('call_id', id).eq('user_id', user.id).in('status', ['ringing', 'connected']).select('id').maybeSingle();
      if (joinError || !joined) throw new Error(uiText("Não foi possível confirmar a participação na chamada."));
    } catch (e) {
      if (generation.current === epoch) { const failure = setupFailure(setupStage.current, e); fail(failure.message, failure.reason); }
      throw e instanceof CallSetupError ? e.originalError : e;
    } finally { if (generation.current === epoch) busy.current = false; }
  }, [user, connect, fail, prepareMicrophone]);

  const endCall = useCallback(async () => {
    const id = callRef.current;
    release();
    if (id && user) {
      try {
        const { error } = await supabase.rpc('finish_direct_call', { p_call_id: id, p_outcome: 'completed' });
        if (error) throw error;
        void reconcileDirectCalls({ callId: id });
      }
      catch { toast({ title: uiText("Chamada terminada neste dispositivo"), description: uiText("Não foi possível confirmar o encerramento remoto."), variant: 'destructive' }); }
    }
  }, [release, user]);

  useEffect(() => {
    if (!state.callId) return;
    const id = state.callId;
    return watchCallTermination({
      read: async () => { const { data, error } = await supabase.from('calls').select('status,end_reason').eq('id', id).maybeSingle(); if (error) throw error; return data || null; },
      subscribe: listener => {
        const ch = supabase.channel(`livekit-call-${id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${id}` }, p => listener({ status: String(p.new.status), end_reason: typeof p.new.end_reason === 'string' ? p.new.end_reason : null })).subscribe();
        return () => { void supabase.removeChannel(ch); };
      },
      onEnded: outcome => { if (callRef.current === id) { release(); setState(s => ({ ...s, callStatus: outcome.status === 'declined' || outcome.end_reason === 'declined' ? 'declined' : 'ended', lastError: callOutcomeMessage(outcome.status, outcome.end_reason) })); } },
    });
  }, [state.callId, release]);
  useEffect(() => () => {
    const id = callRef.current;
    releaseRef.current();
    if (id) void supabase.rpc('finish_direct_call', { p_call_id: id, p_outcome: 'completed' })
      .then(({ error }) => { if (!error) void reconcileDirectCalls({ callId: id }); });
  }, [user?.id]);

  useEffect(() => {
    if (!state.callId) return;
    const id = state.callId;
    const timer = setInterval(() => { void reconcileDirectCalls({ callId: id }); }, 60_000);
    return () => clearInterval(timer);
  }, [state.callId]);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current; if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(!room.localParticipant.isMicrophoneEnabled); refresh(room);
      if (callRef.current && user) await lifecycleRef.current.updateMediaStatus(callRef.current, user.id, !room.localParticipant.isMicrophoneEnabled);
    }
    catch { toast({ title: uiText("Não foi possível alterar o microfone"), variant: 'destructive' }); }
  }, [refresh, user]);
  const toggleVideo = useCallback(async () => {
    const room = roomRef.current;
    const id = callRef.current;
    if (!room || !id || !microphonePublished.current || parked.current || changingCamera.current === room) return;
    const enable = !room.localParticipant.isCameraEnabled;
    changingCamera.current = room;
    setState(s => ({ ...s, isCameraChanging: true }));
    try {
      const track = room.localParticipant.getTrackPublication(sdkRef.current!.Track.Source.Camera)?.videoTrack;
      if (track && rawCamera.current) await track.replaceTrack(rawCamera.current, true);
      if (roomRef.current !== room || parked.current) return;
      processor.current?.stop(); processor.current = null; rawCamera.current = null;
      effects.current = { ...DEFAULT_EFFECTS };
      if (enable) await enableCamera(room, () => roomRef.current === room && !parked.current);
      else await room.localParticipant.setCameraEnabled(false);
      if (roomRef.current !== room) {
        room.localParticipant.getTrackPublication(sdkRef.current!.Track.Source.Camera)?.videoTrack?.stop();
        return;
      }
      if (parked.current) {
        if (room.localParticipant.isCameraEnabled) await room.localParticipant.setCameraEnabled(false);
        return;
      }
      refresh(room);
      if (user) {
        try {
          await lifecycleRef.current.updateMediaStatus(id, user.id, undefined, room.localParticipant.isCameraEnabled);
        } catch {
          if (roomRef.current === room) toast({ title: uiText("Não foi possível sincronizar o estado da câmara.") });
        }
      }
    } catch (error) {
      if (roomRef.current === room && !parked.current) {
        toast({
          title: uiText("Não foi possível alterar a câmara"),
          description: enable ? cameraMessage(error) : undefined,
          variant: 'destructive',
        });
      }
    } finally {
      if (changingCamera.current === room) {
        changingCamera.current = null;
        setState(s => ({ ...s, isCameraChanging: false }));
      }
    }
  }, [refresh, user]);
  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current; if (!room) return;
    try {
      await room.localParticipant.setScreenShareEnabled(!room.localParticipant.isScreenShareEnabled); refresh(room);
      if (callRef.current && user) await lifecycleRef.current.updateMediaStatus(callRef.current, user.id, undefined, undefined, room.localParticipant.isScreenShareEnabled);
    }
    catch { toast({ title: uiText("Partilha de ecrã indisponível"), variant: 'destructive' }); }
  }, [refresh, user]);
  const flipCamera = useCallback(async () => {
    const room = roomRef.current;
    const track = room?.localParticipant.getTrackPublication(sdkRef.current!.Track.Source.Camera)?.videoTrack;
    if (!room || !track) return;
    if (rawCamera.current) await track.replaceTrack(rawCamera.current, true);
    processor.current?.stop(); processor.current = null;
    effects.current = { ...DEFAULT_EFFECTS };
    const facing = track.mediaStreamTrack.getSettings().facingMode;
    await track.restartTrack({ facingMode: facing === 'environment' ? 'user' : 'environment' });
    rawCamera.current = null;
    refresh(room);
  }, [refresh]);
  const applyEffects = useCallback(async (partial: Partial<EffectsConfig>) => {
    const room = roomRef.current;
    const track = room?.localParticipant.getTrackPublication(sdkRef.current!.Track.Source.Camera)?.videoTrack;
    if (!room || !track) return;
    effects.current = { ...effects.current, ...partial };
    rawCamera.current ||= track.mediaStreamTrack;
    const epoch = generation.current;
    const previous = processor.current;
    try {
      if (effectsActive(effects.current)) {
        const next = await VirtualBackgroundProcessor.create(rawCamera.current, effects.current);
        if (generation.current !== epoch || roomRef.current !== room) { next.stop(); return; }
        await track.replaceTrack(next.outputStream.getVideoTracks()[0], true);
        processor.current = next;
      } else { await track.replaceTrack(rawCamera.current, true); processor.current = null; }
      previous?.stop();
      refresh(room);
    } catch {
      if (generation.current !== epoch || !rawCamera.current) return;
      await track.replaceTrack(rawCamera.current, true);
      previous?.stop(); processor.current?.stop(); processor.current = null;
      toast({ title: uiText("Efeito indisponível"), description: uiText("Foi mantida a câmara original.") });
    }
  }, [refresh]);
  const setAudioProcessing = useCallback(async (options: MediaTrackConstraints) => {
    await roomRef.current?.localParticipant.getTrackPublication(sdkRef.current!.Track.Source.Microphone)?.audioTrack?.mediaStreamTrack.applyConstraints(options);
  }, []);
  const setHeld = async (hold: boolean) => {
    const room = roomRef.current;
    if (!room) throw new Error(uiText("Chamada terminada."));
    const local = room.localParticipant;
    if (hold) {
      room.remoteParticipants.forEach(peer => peer.audioTrackPublications.forEach(pub => {
        if (pub.track) pub.track.mediaStreamTrack.enabled = false;
      }));
      parked.current ??= { mic: local.isMicrophoneEnabled, camera: local.isCameraEnabled };
      await local.setMicrophoneEnabled(false);
      await local.setCameraEnabled(false);
      if (local.isScreenShareEnabled) await local.setScreenShareEnabled(false);
    } else if (parked.current) {
      const saved = parked.current;
      if (saved.mic) await local.setMicrophoneEnabled(true);
      if (saved.camera) await local.setCameraEnabled(true);
      parked.current = null;
      room.remoteParticipants.forEach(peer => peer.audioTrackPublications.forEach(pub => {
        if (pub.track) pub.track.mediaStreamTrack.enabled = true;
      }));
    }
    void local.publishData(Uint8Array.of(1, Number(hold)), { reliable: true, topic: 'call-presence' }).catch(() => {});
    refresh(room);
  };

  const recoverAudio = async () => {
    const room = roomRef.current;
    if (!room || parked.current) return;
    // Keep the user gesture for the actual remote HTML audio sinks.
    if (import.meta.env.VITE_KOSOLOLA_IOS === 'true') {
      for (const [key, stream] of streams.current) {
        if (key.startsWith('remote:')) stream.dispatchEvent(new Event('call-resume-audio'));
      }
    }
    // Playback can require a gesture. Do not let that block capture repair.
    const playback = Promise.resolve().then(() => {
      if (roomRef.current === room && !parked.current) return room.startAudio();
    });
    const capture = async () => {
      if (roomRef.current !== room || parked.current || !room.localParticipant.isMicrophoneEnabled) return;
      const mic = room.localParticipant.getTrackPublication(sdkRef.current!.Track.Source.Microphone)?.audioTrack;
      if (mic && !mic.isMuted && (mic.mediaStreamTrack.muted || mic.mediaStreamTrack.readyState === 'ended')) {
        await mic.restartTrack();
      }
      // LiveKit may already have replaced the track during audio routing.
      if (roomRef.current === room && !parked.current) refresh(room);
    };
    const results = await Promise.allSettled([playback, capture()]);
    for (const result of results) if (result.status === 'rejected') throw result.reason;
  };

  return {
    setHeld, recoverAudio,
    reportInterruption: (value: boolean) => {
      void roomRef.current?.localParticipant.publishData(Uint8Array.of(2, Number(value)), { reliable: true, topic: 'call-presence' }).catch(() => {});
    },
    state, initiateCall, answerCall, endCall, toggleMute, toggleVideo, toggleScreenShare, flipCamera,
    declineCall: async (id: string, _target: string) => {
      if (!user) return;
      const { data, error } = await supabase.rpc('finish_direct_call', { p_call_id: id, p_outcome: 'declined' });
      if (error) throw error;
      if (!data) throw new Error(uiText("A chamada já terminou ou foi atendida."));
    },
    markUserInteracted: () => { void roomRef.current?.startAudio(); },
    setVirtualBackground: (background: BgMode) => applyEffects({ background }),
    setCallEffects: applyEffects, setAudioProcessing,
    raiseHand: async (raised: boolean) => { if (callRef.current && user) await lifecycleRef.current.raiseHand(callRef.current, user.id, raised); },
    sendReaction: async (emoji: string) => { if (callRef.current && user) await lifecycleRef.current.sendReaction(callRef.current, user.id, emoji); },
  };
}
