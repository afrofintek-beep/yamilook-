import { Track, type Room, type Participant } from 'livekit-client';

export const modes = ['audio', 'video', 'full'] as const;
export type Mode = typeof modes[number];

export function roster(room: Room) {
  return JSON.stringify([room.localParticipant, ...room.remoteParticipants.values()]
    .map(p => JSON.stringify([p.identity, p.sid])).sort());
}

export function inputs(room: Room, mode: Mode) {
  const stream = (p: Participant) => {
    const tracks: MediaStreamTrack[] = [];
    // Old Academia tokens may still allow a learner screen. Record only the
    // mentor's presentation, matching what the class actually sees.
    const screenAllowed = p === room.localParticipant || !room.name.startsWith('academia-');
    for (const pub of p.trackPublications.values()) {
      if (pub.isMuted) continue;
      if (pub.source !== Track.Source.Microphone && !(mode !== 'audio' && pub.source === Track.Source.Camera)
        && !(mode === 'full' && screenAllowed && pub.source === Track.Source.ScreenShare)) continue;
      const t = pub.track?.mediaStreamTrack;
      if (t && t.readyState === 'live') tracks.push(t);
      else if (pub.source === Track.Source.Microphone) throw new Error('missing microphone');
    }
    return new MediaStream(tracks);
  };
  const local = stream(room.localParticipant);
  const remote = new Map<string, MediaStream>();
  for (const p of room.remoteParticipants.values()) remote.set(p.identity, stream(p));
  return { local, remote };
}
