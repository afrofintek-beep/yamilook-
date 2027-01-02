import { switchCamera, type Facing } from './switchCamera';
import { toast } from 'sonner';
import { useCallCaptureAlerts } from '@/hooks/useCallCaptureAlerts';
import { uiText } from '@/i18n/ui-copy';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track, type Participant } from 'livekit-client';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { logger } from '@/lib/logger';
import { holdCallUpdates } from '@/lib/call-update-guard';

export interface ConversaMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface MokubicoPeer {
  id: string;
  name: string;
  speaking: boolean;
  videoTrack?: Track;
  rearCamera?: boolean;
  screenTrack?: Track;
}

/** Group voice (LiveKit) + persistent text chat (mokubico_messages + realtime)
 *  for a Mokubico conversa. Everyone allowed in can talk; token enforces access. */
export function useMokubicoRoom(conversaId: string | null, roomName: string | null, visible = true) {
  const { user, profile } = useAuth();
  const roomRef = useRef<Room | null>(null);
  const generation = useRef(0);
  const updateHold = useRef<(() => void) | null>(null);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const [connected, setConnected] = useState(false);
  const [screenShareAllowed, setScreenShareAllowed] = useState(false);
  useCallCaptureAlerts(roomRef.current, connected, !!conversaId && window.location.pathname.endsWith('/mokubico/conversa/' + conversaId));
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const cameraLock = useRef(false);
  const facing = useRef<Facing>('user');
  const [cameraBusy, setCameraBusy] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const shareLock = useRef(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [peers, setPeers] = useState<MokubicoPeer[]>([]);
  const [messages, setMessages] = useState<ConversaMessage[]>([]);
  // Each member's read cursor (userId → last_read_at ISO) for ✓/✓✓ receipts.
  const [reads, setReads] = useState<Record<string, string>>({});
  // Participant avatars resolved by identity (= user id), which LiveKit omits.
  const [avatars, setAvatars] = useState<Record<string, string | null>>({});

  // --- Persistent text chat: initial fetch + realtime inserts ---
  useEffect(() => {
    if (!conversaId) return;
    let cancelled = false;

    supabase
      .from('mokubico_messages')
      .select('id, sender_id, sender_name, text, created_at')
      .eq('conversa_id', conversaId)
      .order('created_at', { ascending: true })
      .limit(200)
      .then(({ data }) => {
        if (cancelled || !data) return;
        setMessages(data.map((m) => ({
          id: m.id, senderId: m.sender_id, senderName: m.sender_name || 'Alguém', text: m.text, createdAt: m.created_at,
        })));
      });

    const ch = supabase
      .channel(`mok-msgs-${conversaId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mokubico_messages', filter: `conversa_id=eq.${conversaId}` }, (payload) => {
        const m = payload.new as { id: string; sender_id: string; sender_name: string | null; text: string; created_at: string };
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [
          ...prev,
          { id: m.id, senderId: m.sender_id, senderName: m.sender_name || 'Alguém', text: m.text, createdAt: m.created_at },
        ]));
      })
      .subscribe();

    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, [conversaId]);

  const sendMessage = useCallback(async (text: string) => {
    const t = text.trim();
    if (!t || !conversaId || !user) return;
    await supabase.from('mokubico_messages').insert({
      conversa_id: conversaId, sender_id: user.id, sender_name: profile?.display_name || 'Alguém', text: t,
    });
    // Realtime echoes it back to us (deduped by id), so no optimistic append.
  }, [conversaId, user, profile]);

  // --- Read receipts: mark my cursor, and track everyone's ---
  useEffect(() => {
    if (!conversaId || !user || !visible) return;
    supabase.from('mokubico_conversa_reads').upsert(
      { conversa_id: conversaId, user_id: user.id, last_read_at: new Date().toISOString() },
      { onConflict: 'conversa_id,user_id' },
    ).then(() => { /* fire and forget */ });
  }, [conversaId, user, messages.length, visible]);

  useEffect(() => {
    if (!conversaId) return;
    supabase
      .from('mokubico_conversa_reads')
      .select('user_id, last_read_at')
      .eq('conversa_id', conversaId)
      .then(({ data }) => {
        if (data) setReads(Object.fromEntries(data.map((r) => [r.user_id, r.last_read_at])));
      });
    const ch = supabase
      .channel(`mok-reads-${conversaId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mokubico_conversa_reads', filter: `conversa_id=eq.${conversaId}` }, (payload) => {
        const r = payload.new as { user_id: string; last_read_at: string } | undefined;
        if (r?.user_id) setReads((prev) => ({ ...prev, [r.user_id]: r.last_read_at }));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [conversaId]);

  // Resolve participant avatars (identity = user id) whenever the set changes.
  const peerIds = peers.map((p) => p.id).sort().join(',');
  useEffect(() => {
    const ids = peers.map((p) => p.id);
    if (!ids.length) return;
    supabase.rpc('get_public_profiles_by_ids', { p_ids: ids }).then(({ data }) => {
      if (data) setAvatars((prev) => ({ ...prev, ...Object.fromEntries(data.map((p) => [p.id, p.avatar_url])) }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peerIds]);

  // --- Group voice (LiveKit) ---
  const refreshPeers = useCallback((room: Room) => {
    const mic = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack?.mediaStreamTrack;
    setMicStream(previous => previous?.getAudioTracks()[0] === mic ? previous : mic ? new MediaStream([mic]) : null);
    const speaking = new Set(room.activeSpeakers.map((p) => p.identity));
    const all: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
    setPeers(all.map((p) => {
      const camPub = p.getTrackPublication(Track.Source.Camera);
      const screenPub = p.getTrackPublication(Track.Source.ScreenShare);
      return {
        screenTrack: screenPub && !screenPub.isMuted ? screenPub.track ?? undefined : undefined,
        id: p.identity,
        name: p.name || 'Alguém',
        speaking: speaking.has(p.identity),
        rearCamera: p === room.localParticipant &&
          (camPub?.track?.mediaStreamTrack.getSettings().facingMode ?? facing.current) === 'environment',
        videoTrack: camPub && !camPub.isMuted ? camPub.track ?? undefined : undefined,
      };
    }));
  }, []);

  const getToken = useCallback(async (): Promise<{ token: string; url: string; screenShareAllowed: boolean } | null> => {
    if (!user || !roomName) return null;
    let { data: { session } } = await supabase.auth.getSession();
    if (session?.expires_at && session.expires_at * 1000 < Date.now() + 5000) {
      session = (await supabase.auth.refreshSession()).data.session;
    }
    if (!session?.access_token) return null;
    const { data, error: fnErr } = await supabase.functions.invoke('generate-livekit-token', {
      body: { roomName, participantName: profile?.display_name || 'User', participantIdentity: user.id, isHost: false },
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (fnErr || !data?.token) return null;
    return { token: data.token, url: data.url, screenShareAllowed: data.screenShareAllowed === true };
  }, [user, profile, roomName]);

  const connect = useCallback(async (enableMic = true) => {
    if (!roomName || roomRef.current || connecting) return;
    updateHold.current ??= holdCallUpdates();
    const epoch = ++generation.current;
    setScreenShareAllowed(false);
    setConnecting(true);
    setError(null);
    try {
      const creds = await getToken();
      if (epoch !== generation.current) return;
      if (!creds) throw new Error(uiText("Sem credenciais para entrar."));
      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      const refresh = () => refreshPeers(room);
      room
        .on(RoomEvent.ParticipantConnected, refresh)
        .on(RoomEvent.ParticipantDisconnected, refresh)
        .on(RoomEvent.ActiveSpeakersChanged, refresh)
        .on(RoomEvent.TrackSubscribed, (track) => { if (track.kind === Track.Kind.Audio) track.attach(); refresh(); })
        .on(RoomEvent.TrackUnsubscribed, refresh)
        .on(RoomEvent.TrackMuted, refresh)
        .on(RoomEvent.TrackUnmuted, refresh)
        .on(RoomEvent.LocalTrackPublished, refresh)
        .on(RoomEvent.LocalTrackUnpublished, refresh)
        .on(RoomEvent.Disconnected, () => setConnected(false));
      await room.connect(creds.url, creds.token);
      if (epoch !== generation.current) { await room.disconnect(); return; }
      await room.localParticipant.setMicrophoneEnabled(enableMic);
      if (epoch !== generation.current) { await room.disconnect(); return; }
      setMicOn(enableMic);
      setScreenShareAllowed(creds.screenShareAllowed);
      setConnected(true);
      refreshPeers(room);
    } catch (e) {
      if (epoch !== generation.current) return;
      logger.error('Mokubico room connect failed', 'mokubico', e);
      setError(e instanceof Error ? e.message : uiText("Falha ao entrar na sala."));
      roomRef.current?.disconnect();
      roomRef.current = null;
      const releaseUpdateHold = updateHold.current;
      updateHold.current = null;
      releaseUpdateHold?.();
    } finally {
      if (epoch === generation.current) setConnecting(false);
    }
  }, [roomName, connecting, getToken, refreshPeers]);

  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !micOn;
    await room.localParticipant.setMicrophoneEnabled(next);
    setMicOn(next);
  }, [micOn]);

  const changeCamera = useCallback(async (flip: boolean) => {
    const room = roomRef.current;
    if (!room || cameraLock.current || !connected) return;
    const local = room.localParticipant;
    const current = () => roomRef.current === room && room.state === 'connected';
    cameraLock.current = true;
    setCameraBusy(true);
    try {
      if (!flip) {
        await local.setCameraEnabled(!camOn, { facingMode: facing.current });
        if (current()) setCamOn(local.isCameraEnabled);
      } else {
        const track = local.getTrackPublication(Track.Source.Camera)?.videoTrack;
        if (!track || !local.isCameraEnabled) return;
        const result = await switchCamera(track, facing.current, current);
        if (!current() || result === 'left') return;
        if (result === 'lost') {
          setCamOn(false);
          toast.error(uiText("Câmara indisponível. Volta a ligar a câmara."));
          await local.setCameraEnabled(false);
        } else if (result === 'unavailable') {
          toast.info(uiText("Não foi possível mudar de câmara."));
        } else {
          facing.current = result;
          toast.info(result === 'user' ? uiText("Câmara frontal") : uiText("Câmara traseira"));
        }
      }
    } catch {
      if (current()) toast.error(uiText("Não foi possível activar a câmara. Verifica as permissões."));
    } finally {
      if (current()) refreshPeers(room);
      if (roomRef.current === room) {
        cameraLock.current = false;
        setCameraBusy(false);
      }
    }
  }, [camOn, connected, refreshPeers]);
  const toggleCamera = useCallback(() => changeCamera(false), [changeCamera]);
  const flipCamera = useCallback(() => changeCamera(true), [changeCamera]);

  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !connected || shareLock.current) return;
    const local = room.localParticipant;
    const enable = !local.isScreenShareEnabled;
    if (enable && !screenShareAllowed) return;
    if (enable && !navigator.mediaDevices?.getDisplayMedia) {
      toast.info(uiText("Partilha de ecrã não suportada neste navegador"));
      return;
    }
    const current = () => roomRef.current === room && room.state === 'connected';
    shareLock.current = true;
    setShareBusy(true);
    try {
      // Independent LiveKit publication: never replace the camera or microphone.
      await local.setScreenShareEnabled(enable, { audio: false });
      if (enable && !current()) await local.setScreenShareEnabled(false);
    } catch {
      if (current()) toast.info(uiText("A partilha de ecrã não foi iniciada ou foi interrompida."));
    } finally {
      if (roomRef.current === room) {
        shareLock.current = false;
        setShareBusy(false);
        if (current()) refreshPeers(room);
      }
    }
  }, [connected, refreshPeers, screenShareAllowed]);

  const leave = useCallback(() => {
    generation.current++;
    const releaseUpdateHold = updateHold.current;
    updateHold.current = null;
    roomRef.current?.localParticipant.trackPublications.forEach(p => p.track?.stop());
    roomRef.current?.removeAllListeners();
    void roomRef.current?.disconnect();
    roomRef.current = null;
    setMicStream(null);
    setConnecting(false);
    cameraLock.current = false;
    shareLock.current = false;
    setShareBusy(false);
    facing.current = 'user';
    setCameraBusy(false);
    setCamOn(false);
    setConnected(false);
    setScreenShareAllowed(false);
    releaseUpdateHold?.();
  }, []);

  useEffect(() => leave, [leave]);

  const recoverAudio = async () => {
    const room = roomRef.current;
    if (!room) return;
    await room.startAudio();
    const mic = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
    if (mic && !mic.isMuted) await mic.restartTrack();
    refreshPeers(room);
  };

  return { liveRoom: connected ? roomRef.current : null, micStream, recoverAudio, connect, leave, toggleMic, toggleCamera, flipCamera, cameraBusy, toggleScreenShare, shareBusy, screenShareAllowed: connected && screenShareAllowed, sendMessage, connected, connecting, error, micOn, camOn, peers, messages, reads, avatars, selfId: user?.id ?? '' };
}
