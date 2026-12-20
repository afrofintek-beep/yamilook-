import { createClient } from 'npm:@supabase/supabase-js@2.90.1';
import { decodeJwt } from 'npm:jose@5.9.6';
import { UUID, activeCall } from '../call-push/validation.ts';
import { apnsConfig, deviceToken, sendCallAlert } from './apns.ts';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  try {
    const bearer = req.headers.get('authorization')?.replace(/^Bearer /i, '');
    if (!bearer) return reply({ error: 'auth' }, 401);
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: { user }, error } = await db.auth.getUser(bearer);
    if (error || !user) return reply({ error: 'auth' }, 401);
    // Decode only after the server has validated the very same JWT.
    const session = decodeJwt(bearer).session_id;
    if (typeof session !== 'string' || !UUID.test(session)) return reply({ error: 'session' }, 401);
    const raw = await req.text();
    if (raw.length > 2048) return reply({ error: 'size' }, 413);
    const body = JSON.parse(raw);
    if (body.action === 'remove') {
      const { error } = await db.from('native_call_devices').delete().eq('user_id', user.id).eq('session_id', session);
      if (error) throw error;
      return reply({ ok: true });
    }
    if (body.action === 'status') {
      const { data, error } = await db.from('native_call_devices').select('id').eq('user_id', user.id).eq('session_id', session).gt('expires_at', new Date().toISOString()).maybeSingle();
      if (error) throw error;
      return reply({ enabled: !!data && !!apnsConfig(), configured: !!apnsConfig() });
    }
    if (!apnsConfig()) return reply({ error: 'not_configured' }, 503);
    if (body.action === 'subscribe') {
      if (body.expectedUserId !== user.id) return reply({ error: 'session_changed' }, 409);
      // Capacitor iOS encodes bytes with %02X. Store one canonical token per device.
      const token = typeof body.token === 'string' ? body.token.toLowerCase() : null;
      if (!deviceToken(token)) return reply({ error: 'token' }, 400);
      // A renewed OS token replaces the previous token for this login session.
      // Conflicting ownership fails closed, without silently transferring devices.
      const { error } = await db.from('native_call_devices').upsert({ user_id: user.id, session_id: session,
        token, expires_at: new Date(Date.now() + 30 * 86400000).toISOString() }, { onConflict: 'session_id' });
      if (error) throw error;
      return reply({ ok: true });
    }
    if (body.action !== 'send' || typeof body.callId !== 'string' || !UUID.test(body.callId)) return reply({ error: 'request' }, 400);
    const { data: call, error: ce } = await db.from('calls').select('id,status,initiator_id,created_at').eq('id', body.callId).maybeSingle();
    if (ce) throw ce;
    if (!call || !activeCall(call, user.id)) return reply({ error: 'call_unavailable' }, 403);
    const { data: people, error: pe } = await db.from('call_participants').select('user_id').eq('call_id', call.id).eq('status', 'ringing').neq('user_id', user.id);
    if (pe) throw pe;
    let sent = 0;
    for (const person of people ?? []) {
      const { data: devices, error: de } = await db.from('native_call_devices').select('id').eq('user_id', person.user_id).gt('expires_at', new Date().toISOString()).limit(10);
      if (de) throw de;
      for (const device of devices ?? []) {
        const { data: token, error: claimError } = await db.rpc('claim_native_call_push', { p_call: call.id, p_device: device.id, p_caller: user.id });
        if (claimError) throw claimError;
        if (!token) continue;
        try {
          const result = await sendCallAlert(token, call.id, Date.parse(call.created_at) + 90000);
          if (result.sent) sent++;
          if (result.expired) await db.from('native_call_devices').delete().eq('id', device.id).eq('token', token);
        } catch { console.warn('Native call alert delivery unavailable'); }
      }
    }
    return reply({ ok: true, sent });
  } catch { return reply({ error: 'unavailable' }, 500); }
});
