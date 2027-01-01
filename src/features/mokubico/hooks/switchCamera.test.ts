import { expect, it, vi } from 'vitest';
import { switchCamera } from './switchCamera';

function fake(facingMode = 'user') {
  const mediaStreamTrack = { readyState:'live', getSettings: () => ({ facingMode }) } as MediaStreamTrack;
  return { mediaStreamTrack, stop:vi.fn(), restartTrack:vi.fn(async (opts?: {facingMode?:string}) => {
    facingMode = opts?.facingMode ?? 'user';
  }) };
}
it('switches both ways using the actual lens', async () => {
  const track = fake();
  expect(await switchCamera(track,'user',()=>true)).toBe('environment');
  expect(await switchCamera(track,'user',()=>true)).toBe('user');
  expect(track.stop).not.toHaveBeenCalled();
});
it('detects a browser keeping the same lens', async () => {
  const track = fake();
  track.restartTrack.mockResolvedValueOnce(undefined);
  expect(await switchCamera(track,'user',()=>true)).toBe('unavailable');
});
it('restores the previous lens when opening the other one fails', async () => {
  const track = fake('environment');
  track.restartTrack.mockRejectedValueOnce(new Error());
  expect(await switchCamera(track,'user',()=>true)).toBe('unavailable');
  expect(track.restartTrack).toHaveBeenLastCalledWith({facingMode:'environment'});
});
it('signals when neither lens opens', async () => {
  const track = fake();
  track.restartTrack.mockRejectedValue(new Error());
  expect(await switchCamera(track,'user',()=>true)).toBe('lost');
});
it('releases a late result after leaving', async () => {
  const track = fake();
  expect(await switchCamera(track,'user',()=>false)).toBe('left');
  expect(track.stop).toHaveBeenCalledOnce();
});
