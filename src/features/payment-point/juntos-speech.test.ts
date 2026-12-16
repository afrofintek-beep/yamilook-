// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest';
const session = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: session } } }));
import { createJuntosSpeaker } from './juntos-speech';
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function setup() {
  session.mockResolvedValue({ data: { session: { access_token: 'token' } } });
  const play = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('Audio', class { play=play; pause=vi.fn(); removeAttribute=vi.fn(); load=vi.fn(); });
  URL.createObjectURL = vi.fn(() => 'blob:audio'); URL.revokeObjectURL = vi.fn();
  return { play, fail: vi.fn() };
}
it('ignores responses that arrive after stop', async () => {
  const {play,fail}=setup(); let finish!: (r: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(r => { finish=r; })));
  const s=createJuntosSpeaker(fail); const pending=s.speak('Olá');
  await vi.waitFor(() => expect(finish).toBeDefined());
  s.stop(); finish(new Response('audio',{headers:{'content-type':'audio/mpeg'}})); await pending;
  expect(play).not.toHaveBeenCalled(); expect(fail).not.toHaveBeenCalled();
});
it('reports playback blocking without falling back to a different voice', async () => {
  const {play,fail}=setup(); play.mockRejectedValue(new Error('NotAllowedError'));
  vi.stubGlobal('fetch', vi.fn(async () => new Response('audio',{headers:{'content-type':'audio/mpeg'}})));
  await createJuntosSpeaker(fail).speak('Olá'); expect(fail).toHaveBeenCalledOnce(); expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:audio');
});
it('does not play an unavailable or unauthenticated response', async () => {
  const {play,fail}=setup(); vi.stubGlobal('fetch', vi.fn(async () => new Response('{}',{status:503})));
  await createJuntosSpeaker(fail).speak('Olá'); expect(play).not.toHaveBeenCalled(); expect(fail).toHaveBeenCalledOnce();
});
