export const EMILIANO = 'f3HEwwUettT0fiXceN2G';
const origins = new Set(['https://kosolola.com', 'https://www.kosolola.com', 'https://yamilook.com', 'https://www.yamilook.com']);
type Deps = { env: (key: string) => string | undefined; fetch: typeof fetch };
export function speechHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('origin') || '';
    if (!origins.has(origin)) return new Response(null, { status: 403 });
    const headers = { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store' };
    const error = (status: number, code: string) => Response.json({ error: code }, { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    if (req.method !== 'POST') return error(405, 'method_not_allowed');
    const auth = req.headers.get('authorization') || '';
    if (!/^Bearer \S+$/i.test(auth)) return error(401, 'unauthorized');
    try {
      // Bound the request even when Content-Length is absent or forged.
      const reader = req.body?.getReader();
      if (!reader) return error(400, 'invalid_text');
      let size = 0; const chunks: Uint8Array[] = [];
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4096) { await reader.cancel(); return error(413, 'too_large'); }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      let body;
      try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { return error(400, 'invalid_text'); }
      const text = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > 800) return error(400, 'invalid_text');
      const base = deps.env('SUPABASE_URL')!;
      const apikey = deps.env('SUPABASE_ANON_KEY')!;
      const user = await deps.fetch(`${base}/auth/v1/user`, {
        headers: { apikey, Authorization: auth }, signal: AbortSignal.timeout(5000),
      });
      if (!user.ok || !(await user.json()).id) return error(401, 'unauthorized');
      const key = deps.env('ELEVENLABS_API_KEY');
      if (!key || deps.env('JUNTOS_VOICE_ENABLED') !== 'true') return error(503, 'voice_not_configured');
      // RPC checks live session, wallet policy and a durable daily character quota.
      const permission = await deps.fetch(`${base}/rest/v1/rpc/juntos_voice_allow`, {
        method: 'POST', headers: { apikey, Authorization: auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_characters: text.length }), signal: AbortSignal.timeout(5000),
      });
      if (!permission.ok) return error(403, 'voice_not_allowed');
      if ((await permission.json()) !== true) return error(429, 'voice_limit');
      const result = await deps.fetch(`https://api.elevenlabs.io/v1/text-to-speech/${EMILIANO}?output_format=mp3_44100_128`, {
        method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' }),
        signal: AbortSignal.timeout(20000),
      });
      console.info(JSON.stringify({ event: 'juntos_speech', status: result.status, characters: text.length }));
      if (!result.ok || !result.headers.get('content-type')?.startsWith('audio/')) return error(502, 'voice_unavailable');
      return new Response(result.body, { headers: { ...headers, 'Content-Type': 'audio/mpeg' } });
    } catch { return error(503, 'voice_unavailable'); }
  };
}
