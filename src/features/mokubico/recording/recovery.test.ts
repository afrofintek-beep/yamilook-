import { expect, it } from 'vitest';
import { recover, playable } from './archive';

it('rejects a five-byte fragment before opening a decoder', async () => {
  expect(await playable(new Blob(['12345']))).toBe(false);
});

it('restores only contiguous data and never duplicates a final clip or inherits consent', async () => {
  const part = (id: string, i: number) => ({
    id: [id, i] as [string, number], title: id, date: 1, blob: new Blob([String(i)], {type:'audio/webm'})
  });
  const clips = recover([part('a',0),part('a',1),part('a',3),part('b',0),part('c',1)], new Set(['b']));
  expect(clips).toHaveLength(1);
  expect(clips[0].partial).toBe(true);
  expect(clips[0].grant).toBeUndefined();
  expect(clips[0].blob.size).toBe(2);
  expect(clips[0].blob.type).toBe('audio/webm');
});

it('retains the last segment time and reconstructs a long contiguous prefix without a grant', () => {
  const parts = Array.from({length:510}, (_, i) => ({
    id: ['recording', i] as [string,number], title:'Local', date:1000+i,
    blob:new Blob(['ab'], {type:'video/mp4'})
  }));
  const [copy] = recover(parts, new Set());
  expect(copy.segments).toBe(510);
  expect(copy.date).toBe(1509);
  expect(copy.blob.size).toBe(1020);
  expect(copy.grant).toBeUndefined();
});
