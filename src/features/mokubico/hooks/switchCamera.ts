import type { LocalVideoTrack } from 'livekit-client';

export type Facing = 'user' | 'environment';

export async function switchCamera(track: Pick<LocalVideoTrack, 'mediaStreamTrack' | 'restartTrack' | 'stop'>,
  previous: Facing, current: () => boolean): Promise<Facing | 'unavailable' | 'lost' | 'left'> {
  const before = track.mediaStreamTrack.getSettings();
  const from = before.facingMode === 'environment' || before.facingMode === 'user' ? before.facingMode : previous;
  const target = from === 'user' ? 'environment' : 'user';
  const stale = () => {
    if (current()) return false;
    track.stop();
    return true;
  };
  try {
    await track.restartTrack({ facingMode: target });
    if (stale()) return 'left';
    const after = track.mediaStreamTrack.getSettings();
    if (track.mediaStreamTrack.readyState !== 'live') throw new Error('camera ended');
    if (after.facingMode === from || (before.deviceId && after.deviceId === before.deviceId && after.facingMode !== target))
      return 'unavailable';
    return target;
  } catch {
    if (stale()) return 'left';
    // Safari can release the first lens before trying the second.
    try {
      await track.restartTrack({ facingMode: from });
      if (stale()) return 'left';
      if (track.mediaStreamTrack.readyState === 'live') return 'unavailable';
    } catch { if (stale()) return 'left'; }
    return 'lost';
  }
}
