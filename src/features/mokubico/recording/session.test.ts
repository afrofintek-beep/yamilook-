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
  return {controller, receive, recorder, save, handlers, remoteParticipants, current:():View|null => view};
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

it('withdraws consent for the original group after a participant leaves', async () => {
  const vote = vi.fn().mockResolvedValue('ok');
  const t = setup('a',true,vote);
  t.receive('host','ask');
  await t.controller.accept();
  t.remoteParticipants.delete('b');
  t.handlers.get(RoomEvent.ParticipantDisconnected)?.();
  expect(vote).toHaveBeenLastCalledWith({room:'mok-test',recording:'request1',members:['a','b','host']},'withdraw');
});
