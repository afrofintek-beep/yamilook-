import { describe, it, expect, vi } from 'vitest';
import { speechHandler, EMILIANO } from '../../supabase/functions/juntos-speech/handler';
function setup(opts: { auth?: boolean; allow?: boolean; configured?: boolean; upstream?: boolean } = {}) {
  const call = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'user' }, { status: opts.auth === false ? 401 : 200 });
    if (url.endsWith('/rpc/juntos_voice_allow')) return Response.json(opts.allow !== false);
    return new Response('audio', { status: opts.upstream === false ? 500 : 200, headers: { 'content-type': 'audio/mpeg' } });
  });
  const env: Record<string,string> = { SUPABASE_URL: 'https://project.test', SUPABASE_ANON_KEY: 'public', ELEVENLABS_API_KEY: 'private', JUNTOS_VOICE_ENABLED: opts.configured === false ? 'false' : 'true' };
  return { call, handle: speechHandler({ fetch: call as typeof fetch, env: k => env[k] }) };
}
const request = (text = 'Qual foi o total da conta?') => new Request('https://edge.test', {
  method: 'POST', headers: { origin: 'https://kosolola.com', authorization: 'Bearer token' }, body: JSON.stringify({ text, voice_id: 'attacker' }),
});
describe('Emiliano speech gateway', () => {
  it('uses the fixed voice and never returns the provider key', async () => {
    const { handle, call } = setup(); const result = await handle(request());
    expect(result.status).toBe(200);
    expect(await result.text()).toBe('audio');
    expect(call.mock.calls[2][0]).toContain(EMILIANO);
    expect(call.mock.calls[2][1].headers).toHaveProperty('xi-api-key', 'private');
    expect(result.headers.get('cache-control')).toBe('no-store');
  });
  it.each([[{ auth:false },401,1],[{allow:false},429,2],[{configured:false},503,1],[{upstream:false},502,3]] as const)('fails closed: %j', async (options,status,calls) => {
    const { handle,call }=setup(options); expect((await handle(request())).status).toBe(status); expect(call).toHaveBeenCalledTimes(calls);
  });
  it('rejects large text before contacting services', async () => {
    const {handle,call}=setup(); expect((await handle(request('a'.repeat(801)))).status).toBe(400);
    expect((await handle(request('a'.repeat(5000)))).status).toBe(413); expect(call).not.toHaveBeenCalled();
  });
  it('rejects unsupported origins', async () => {
    const {handle,call}=setup(); expect((await handle(new Request('https://edge.test'))).status).toBe(403); expect(call).not.toHaveBeenCalled();
  });
});
