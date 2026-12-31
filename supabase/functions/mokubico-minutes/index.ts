import { createClient } from 'npm:@supabase/supabase-js@2.49.1';
import { generate } from './provider.ts';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Cache-Control':'no-store',
};
const reply = (status: number, text = '') => Response.json({ text }, { status, headers });
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{headers});
  if (req.method !== 'POST') return reply(405);
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return reply(401);
  const size = Number(req.headers.get('content-length'));
  if (!(size > 0 && size < 10000000)) return reply(413);
  try {
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!,
      {global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user}} = await client.auth.getUser(auth.slice(7));
    if (!user) return reply(401);
    const form = await req.formData();
    const action = String(form.get('action'));
    const key = Deno.env.get('OPENAI_API_KEY');
    if (action === 'ready') return reply(200, key ? 'ready' : 'disabled');
    if (!key && action!=='withdraw') return reply(503);
    const room = String(form.get('room'));
    const academia = room.startsWith('academia-') && uuid.test(room.slice('academia-'.length));
    if (action === 'ready-academia') {
      if (!academia) return reply(400);
      const {data, error} = await client.rpc('academia_ai_check', {
        p_room:room, p_recording:null, p_members:[], p_action:'ready',
      });
      return reply(200, !error && data === true ? 'ready' : 'disabled');
    }
    const recording = String(form.get('recording'));
    const members = String(form.get('members')).split(',');
    if (!['allow','withdraw','minutes','transcribe'].includes(action) || !uuid.test(recording) ||
      (!academia && !room.startsWith('mok-')) || room.length>200 || members.length>200 || !members.every(id=>uuid.test(id)) ||
      !members.includes(user.id)) return reply(400);
    const {data, error} = await client.rpc(academia ? 'academia_ai_check' : 'mokubico_ai_check',{
      p_room:room,p_recording:recording,p_members:members,p_action:action,
    });
    if (error || data !== true) return reply(403);
    if (action === 'withdraw') return reply(200,'ok');
    if (!key) return reply(503);
    if (action === 'allow') return reply(200,'ok');
    const input = form.get('input');
    if (action === 'transcribe' ? !(input instanceof File) : typeof input !== 'string') return reply(400);
    if (input === null) return reply(400);
    const text = await generate(typeof input === 'string' ? input : new Uint8Array(await input.arrayBuffer()),
      { key, academia, speech:Deno.env.get('MOKUBICO_SPEECH_MODEL') || 'gpt-transcribe',
        writer:Deno.env.get('MOKUBICO_MINUTES_MODEL') || 'gpt-4.1-mini' });
    return reply(200, text);
  } catch { return reply(502); }
});
