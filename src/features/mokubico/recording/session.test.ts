import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RoomEvent, Track, type Room } from 'livekit-client';
import { session, type View } from './session';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('MediaStream', class {
    constructor(public tracks: {kind:string}[]) {}
    getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); }
  });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function setup(local = 'host', ai=false, vote=vi.fn().mockResolvedValue('ok')) {
  const handlers = new Map<string, (...a:unknown[]) => void>();
  const publishData = vi.fn().mockResolvedValue(undefined);
  const people = ['host','a','b'].map(identity => ({ identity, sid:'sid-' + identity, publishData,
    trackPublications: new Map([['mic', { source:Track.Source.Microphone,
      track:{ mediaStreamTrack:{ kind:'audio', readyState:'live' } } }]]) }));
  const remoteParticipants = new Map(people.filter(p => p.identity !== local).map(p => [p.identity,p]));
  const room = { name:'mok-test', state:'connected', remoteParticipants, localParticipant:people.find(p => p.identity === local),
    on:(event:string, fn:(...a:unknown[]) => void) => handlers.set(event,fn), off:(e:string) => handlers.delete(e) };
  const recorder = { start:vi.fn(() => true), stop:vi.fn(async () => null), pause:vi.fn(() => true), update:vi.fn(() => true) };
  const save = vi.fn();
  let view: View | null = null;
  const controller = session(room as unknown as Room, 'host', recorder, next => { view = next; }, save, vote);
  controller.request('audio',ai);
  const id = local === 'host' ? JSON.parse(new TextDecoder().decode(publishData.mock.calls[0][0])).id : 'request1';
  const receive = (sender:string, action = 'yes', request = id, mode = 'audio', useAI=ai) =>
    handlers.get(RoomEvent.DataReceived)?.(new TextEncoder().encode(JSON.stringify({id:request, mode, action})),
      remoteParticipants.get(sender), 0, useAI ? 'mokubico.record.ai.v1' : 'mokubico.record.v1');
  return {publishData, controller, receive, recorder, save, handlers, remoteParticipants, current:():View|null => view};
}

it('requires every distinct sender for the same request and mode', () => {
  const t = setup();
  t.receive('a'); t.receive('a'); t.receive('b','yes','old'); t.receive('b','yes',undefined,'full');
  expect(t.recorder.start).not.toHaveBeenCalled();
  t.receive('b');
  expect(t.recorder.start).toHaveBeenCalledTimes(1);
  expect(t.current()?.phase).toBe('recording');
  t.controller.pause(); expect(t.current()?.phase).toBe('paused');
  t.controller.pause(); expect(t.current()?.phase).toBe('recording');
  t.receive('a','no'); t.controller.dispose();
  expect(t.save).toHaveBeenCalledTimes(1);
});
it('refusal or deadline prevents capture', () => {
  const t = setup(); t.receive('a','no'); t.receive('a'); t.receive('b');
  expect(t.recorder.start).not.toHaveBeenCalled();
  t.controller.request('audio'); vi.advanceTimersByTime(60000);
  expect(t.current()).toBeNull();
  expect(t.save).not.toHaveBeenCalled();
});
it.each([RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.Disconnected,RoomEvent.Reconnecting])('stops on %s', event => {
  const t = setup(); t.receive('a'); t.receive('b'); t.handlers.get(event)?.();
  expect(t.current()).toBeNull(); expect(t.save).toHaveBeenCalledOnce();
});
it('stops if the same identity rejoins with another SID or confirmations lapse', () => {
  const t = setup(); t.receive('a'); t.receive('b');
  t.remoteParticipants.get('a')!.sid = 'other'; vi.advanceTimersByTime(500);
  expect(t.save).toHaveBeenCalledOnce();
  const u = setup(); u.receive('a'); u.receive('b'); vi.advanceTimersByTime(8500);
  expect(u.save).toHaveBeenCalledOnce();
});
it('only the host can ask and guests can withdraw', () => {
  const t = setup('a'); t.receive('b','ask'); expect(t.current()).toBeNull();
  t.receive('host','ask'); expect(t.current()?.accepted).toBe(false);
  t.controller.accept(); t.receive('host','recording'); expect(t.current()?.phase).toBe('recording');
  t.controller.stop(); t.receive('host','ask'); expect(t.current()).toBeNull();
  expect(t.recorder.start).not.toHaveBeenCalled();
});

it('rejects ordinary recording votes for an AI round and requires explicit host stop',()=>{
  const t = setup('host',true);
  t.receive('a','yes',undefined,'audio',false);
  t.receive('b');
  expect(t.recorder.start).not.toHaveBeenCalled();
  t.receive('a');
  t.controller.stop();
  expect(t.save.mock.calls[0][2]).toMatchObject({room:'mok-test',members:['a','b','host']});
  const other = setup('host',true); other.receive('a'); other.receive('b'); other.receive('b','no');
  expect(other.save.mock.calls[0][2]).toBeUndefined();
});
it('registers separate AI consent and withdrawal, failing closed on service errors',async()=>{
  const vote=vi.fn().mockResolvedValue('ok');
  const t=setup('a',true,vote);
  t.receive('host','ask');
  await t.controller.accept();
  expect(t.current()?.accepted).toBe(true);
  t.controller.stop();
  expect(vote.mock.calls.map(c=>c[1])).toEqual(['allow','withdraw']);
  const other=setup('a',true,vi.fn().mockRejectedValue(new Error()));
  other.receive('host','ask'); await other.controller.accept();
  expect(other.current()).toBeNull();
});

function solo() {
  const t = setup();
  t.controller.stop();
  const guest = t.remoteParticipants.get('a')!;
  t.remoteParticipants.clear();
  t.publishData.mockClear();
  t.controller.request('video');
  return { ...t, join() {
    t.remoteParticipants.set('a', guest);
    t.handlers.get(RoomEvent.ParticipantConnected)?.();
    return JSON.parse(new TextDecoder().decode(t.publishData.mock.calls[0][0])).id;
  }};
}

it('records locally with no peers or consent traffic and saves once', () => {
  const t = solo();
  vi.advanceTimersByTime(61000);
  expect(t.current()?.phase).toBe('recording');
  expect(t.recorder.start).toHaveBeenCalledWith(expect.anything(), new Map(), null, new Map(), true, undefined);
  t.controller.stop();
  t.controller.dispose();
  expect(t.publishData).not.toHaveBeenCalled();
  expect(t.save).toHaveBeenCalledOnce();
  expect(t.save.mock.calls[0][2]).toBeUndefined();
});

it('closes solo video and waits for both consent and encoder shutdown', async () => {
  const t = solo();
  const id = t.join();
  expect(t.save).toHaveBeenCalledOnce();
  expect(t.current()?.phase).toBe('pending');
  t.receive('a','yes',id,'video');
  expect(t.recorder.start).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect(t.recorder.start).toHaveBeenCalledTimes(2);
  expect(t.current()?.phase).toBe('recording');
});

it('cannot restart after a guest refuses while the solo clip is closing', async () => {
  const t = solo();
  const id = t.join();
  t.receive('a','no',id,'video');
  await Promise.resolve();
  t.receive('a','yes',id,'video');
  expect(t.current()).toBeNull();
  expect(t.recorder.start).toHaveBeenCalledOnce();
});

it('repeats the same request for late listeners without starting on timeout', async () => {
  const t = solo();
  const id = t.join();
  await Promise.resolve();
  vi.advanceTimersByTime(2000);
  expect(JSON.parse(new TextDecoder().decode(t.publishData.mock.calls[1][0]))).toMatchObject({ id, action: 'ask' });
  vi.advanceTimersByTime(58000);
  expect(t.current()).toBeNull();
  expect(t.recorder.start).toHaveBeenCalledOnce();
});

it('waits for the final save on exit without duplicating it on disconnect', async () => {
  const t = setup();
  t.receive('a'); t.receive('b');
  let release!: () => void;
  t.save.mockReturnValue(new Promise<void>(resolve => { release = resolve; }));
  const done = vi.fn();
  const finishing = t.controller.finish().then(done);
  t.handlers.get(RoomEvent.Disconnected)?.();
  t.controller.dispose();
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  release();
  await finishing;
  expect(t.recorder.stop).toHaveBeenCalledOnce();
  expect(t.save).toHaveBeenCalledOnce();
});

it('records a guest screen only after all participants consent to full recording', () => {
  const t = setup();
  t.controller.stop();
  t.publishData.mockClear();
  t.remoteParticipants.get('a')!.trackPublications.set('screen', {
    source: Track.Source.ScreenShare, track: { mediaStreamTrack: { kind: 'video', readyState: 'live' } },
  });
  t.controller.request('full');
  const id = JSON.parse(new TextDecoder().decode(t.publishData.mock.calls[0][0])).id;
  t.receive('a', 'yes', id, 'full');
  t.receive('b', 'yes', id, 'video');
  expect(t.recorder.start).not.toHaveBeenCalled();
  t.receive('b', 'yes', id, 'full');
  expect(t.recorder.start).toHaveBeenCalledOnce();
  expect(t.current()?.phase).toBe('recording');
  t.controller.dispose();
});
