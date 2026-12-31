import type { Permission } from './meeting';
import { RoomEvent, type Room, type RemoteParticipant } from 'livekit-client';
import type { useCallRecorder } from '@/hooks/useCallRecorder';
import { inputs, modes, roster, type Mode } from './media';

const topic = 'mokubico.record.v1';
const aiTopic = 'mokubico.record.ai.v1';
type Phase = 'pending' | 'recording' | 'paused';
export type View = { ai: boolean; mode: Mode; phase: Phase; accepted: boolean; waiting: number };
type Session = View & { id: string; group: string; members: string[]; deadline: number; seen: Map<string, number> };
type Reason = 'expired' | 'changed' | 'failed' | 'stopped' | 'refused';
type Recorder = ReturnType<typeof useCallRecorder>;

// All messages are scoped to the LiveKit room and a fresh consent round.
// Only use the sender supplied by LiveKit. Never read a user ID from the payload.
export function session(room: Room, hostId: string, recorder: Recorder,
  render: (view: View | null, reason?: Reason) => void,
  save: (id: string, data: Promise<Blob | null>, grant?: Permission) => void,
  vote?: (grant: Permission, action: 'allow' | 'withdraw') => Promise<string>) {
  const host = room.localParticipant.identity === hostId;
  let current: Session | null = null;
  let lastSent = 0;
  const seenIds = new Set<string>();
  function grant(s: Session): Permission {
    return { room: room.name, recording: s.id,
      members: s.members };
  }
  function show(s: Session) {
    render({ ai:s.ai, mode: s.mode, phase: s.phase, accepted: s.accepted, waiting: room.remoteParticipants.size - s.seen.size });
  }
  function send(s: Session, action: string) {
    const bytes = new TextEncoder().encode(JSON.stringify({ id: s.id, mode: s.mode, action }));
    lastSent = Date.now();
    void room.localParticipant.publishData(bytes, { topic:s.ai ? aiTopic : topic, reliable: true,
      destinationIdentities: host ? undefined : [hostId] }).catch(() => {
      if (current === s) end('failed', false);
    });
  }
  function end(reason: Reason = 'stopped', notify = true) {
    const s = current;
    if (!s) return;
    current = null;
    if (host && s.phase !== 'pending') save(s.id, recorder.stop(),
      s.ai && reason==='stopped' && s.group===roster(room) && room.state==='connected' ? grant(s) : undefined);
    if (!host && notify && s.ai && s.accepted) void vote?.(grant(s),'withdraw').catch(() => {});
    if (notify) send(s, host ? 'stop' : 'no');
    render(null, reason);
  }
  function begin(id: string, mode: Mode, ai: boolean): Session {
    seenIds.add(id);
    const s: Session = { ai, id, mode, group: roster(room),
      members: [room.localParticipant.identity, ...room.remoteParticipants.keys()].sort(), phase: 'pending', accepted: host,
      deadline: Date.now() + 60000, seen: new Map(), waiting: room.remoteParticipants.size };
    current = s;
    show(s);
    return s;
  }
  function valid(s: Session) {
    if (s !== current) return false;
    if (room.state !== 'connected' || s.group !== roster(room)) { end('changed'); return false; }
    const now = Date.now();
    if (s.deadline <= now || [...s.seen.values()].some(t => now - t > 8000)) {
      end('expired'); return false;
    }
    return true;
  }
  function sync(s: Session) {
    if (!host || !valid(s)) return;
    try {
      const { local, remote } = inputs(room, s.mode);
      if (s.phase === 'pending') {
        const streams = [local, ...remote.values()];
        if (!streams.some(x => x.getAudioTracks().length) ||
          (s.mode === 'full' && !room.localParticipant.isScreenShareEnabled) ||
          !recorder.start(local, remote, null, new Map(), s.mode !== 'audio')) return end('failed');
        s.phase = 'recording';
        s.deadline = Infinity;
        show(s);
        send(s, s.phase);
      } else if (!recorder.update(local, remote)) end('failed');
    } catch { end('failed'); }
  }
  function receive(data: Uint8Array, peer?: RemoteParticipant, _kind?: unknown, channel?: string) {
    if ((channel !== topic && channel !== aiTopic) || !peer || data.length > 512 || room.remoteParticipants.get(peer.identity)?.sid !== peer.sid) return;
    let msg;
    try { msg = JSON.parse(new TextDecoder().decode(data)); } catch { return; }
    if (!msg || typeof msg.id !== 'string' || !msg.id || !modes.includes(msg.mode)) return;
    const s = current;
    if (!host && peer.identity === hostId && msg.action === 'ask' && !s && !seenIds.has(msg.id)) {
      begin(msg.id, msg.mode, channel===aiTopic);
      return;
    }
    if (!s || (channel===aiTopic)!==s.ai || msg.id !== s.id || msg.mode !== s.mode || !valid(s)) return;
    if (host) {
      if (msg.action === 'no') return end('refused');
      if (msg.action !== 'yes') return;
      s.seen.set(peer.identity, Date.now());
      if (s.phase === 'pending') {
        if (s.seen.size === room.remoteParticipants.size) sync(s);
        else show(s);
      }
    } else if (peer.identity === hostId) {
      if (msg.action === 'stop') return end('stopped', false);
      if (s.accepted && (msg.action === 'recording' || msg.action === 'paused')) {
        s.phase = msg.action;
        s.deadline = Date.now() + 8000;
        show(s);
      }
    }
  }
  function tick() {
    const s = current;
    if (!s || !valid(s)) return;
    if (host && s.phase !== 'pending') sync(s);
    if (current !== s || Date.now() - lastSent < 2000) return;
    if (!host && s.accepted) send(s, 'yes');
    if (host && s.phase !== 'pending') send(s, s.phase);
  }
  const timer = setInterval(tick, 500);
  const changed = () => end('changed');
  if (typeof window !== 'undefined') window.addEventListener('pagehide', changed);
  const media = () => { if (current && current.phase !== 'pending') sync(current); };
  const boundaries = [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected,
    RoomEvent.Reconnecting, RoomEvent.Disconnected] as const;
  const events = [RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished] as const;
  for (const event of boundaries) room.on(event, changed);
  for (const event of events) room.on(event, media);
  room.on(RoomEvent.DataReceived, receive);
  return {
    request(mode: Mode, ai=false) {
      if (!host || current || !room.remoteParticipants.size || room.state !== 'connected') return;
      send(begin(crypto.randomUUID(), mode, ai), 'ask');
    },
    async accept() {
      const s = current;
      if (!s || host || s.phase !== 'pending' || !valid(s)) return;
      if (s.ai) {
        const permission = grant(s);
        try {
          if (!vote || await vote(permission,'allow') !== 'ok') throw new Error('consent');
        } catch {
          if (s === current) end('failed');
          return;
        }
        if (!valid(s)) {
          void vote(permission,'withdraw').catch(() => {});
          return;
        }
      }
      s.accepted = true;
      show(s);
      send(s, 'yes');
    },
    pause() {
      const s = current;
      if (!host || !s || s.phase === 'pending' || !valid(s)) return;
      if (!recorder.pause(s.phase === 'recording')) return end('failed');
      s.phase = s.phase === 'recording' ? 'paused' : 'recording';
      show(s);
      send(s, s.phase);
    },
    stop: () => {
      if (current && valid(current)) end();
    },
    dispose() {
      clearInterval(timer);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', changed);
      for (const event of boundaries) room.off(event, changed);
      for (const event of events) room.off(event, media);
      room.off(RoomEvent.DataReceived, receive);
      end('changed');
    },
  };
}
