import { fcmConfigured, fcmToken, sendFcm } from './fcm.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.90.1';
import { decodeJwt } from 'npm:jose@5.9.6';
import { UUID, activeCall } from '../call-push/validation.ts';
import { apnsConfig, appTopic, deviceToken, sendCallAlert, sendVoipAlert } from './apns.ts';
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
    if (raw.length > 4096) return reply({ error: 'size' }, 413);
    const body = JSON.parse(raw);
    // Only namespaced operations select KOSOLOLA.
    // Never use an arbitrary client supplied endpoint, topic or key.
    const kosolola = ['kosolola-subscribe','kosolola-status','kosolola-remove','kosolola-message-preference','kosolola-voip-token'].includes(body.action);
    const topic = kosolola ? 'com.kosolola.app' : 'com.yamilook.app';
    const action = kosolola ? body.action.slice('kosolola-'.length) : body.action;
    const android = kosolola && body.platform === 'android';
    const configured = () => android ? fcmConfigured() : !!apnsConfig(topic);
    const ownDevice = () => {
      const q = db.from('native_call_devices').select('id,token,message_alerts,voip_token,expires_at,app_bundle_id')
        .eq('user_id',user.id).eq('session_id',session);
      return q.maybeSingle();
    };
    if (action === 'remove') {
      const { error } = await db.from('native_call_devices').delete().eq('user_id', user.id).eq('session_id', session).eq('app_bundle_id', topic);
      if (error) throw error;
      return reply({ ok: true });
    }
    if ((kosolola && action === 'message-preference') || action === 'voip-token') {
      if (android && action === 'voip-token') return reply({error:'platform'},400);
      if(body.expectedUserId !== user.id) return reply({ error: 'session_changed' },409);
      if(action==='message-preference' && typeof body.enabled!=='boolean') return reply({error:'preference'},400);
      if(action==='voip-token' && body.token!==null && !deviceToken(body.token)) return reply({error:'token'},400);
      const changes=action==='message-preference'?{message_alerts:body.enabled}:{voip_token:body.token};
      const {data,error}=await db.from('native_call_devices').update(changes).eq('user_id',user.id).eq('session_id',session).eq('app_bundle_id',topic).gt('expires_at',new Date().toISOString()).select('id').maybeSingle();
      if(error) throw error;
      if(!data) return reply({error:'subscription_required'},409);
      return reply(android ? {ok:true,deviceId:data.id} : {ok:true});
    }
    if (action === 'status') {
      const { data, error } = await db.from('native_call_devices').select('id,message_alerts,voip_token,token').eq('user_id', user.id).eq('session_id', session).eq('app_bundle_id', topic).gt('expires_at', new Date().toISOString()).maybeSingle();
      if (error) throw error;
      const active = data && android === fcmToken(data.token) ? data : null;
      return reply({ enabled: !!active && configured(), configured: configured(), voip: !!active?.voip_token, ...(kosolola ? { messages: active?.message_alerts === true } : {}) });
    }
    if (action === 'subscribe') {
      if (!configured()) return reply({ error: 'not_configured' }, 503);
      if (body.expectedUserId !== user.id) return reply({ error: 'session_changed' }, 409);
      if (typeof body.token !== 'string') return reply({ error: 'token' }, 400);
      const token = android ? 'fcm:' + body.token : body.token.toLowerCase();
      if (android ? !fcmToken(token) : !deviceToken(token)) return reply({ error: 'token' }, 400);
      const { data: existing, error: lookupError } = await ownDevice();
      if (lookupError) throw lookupError;
      if (existing && (existing.app_bundle_id !== topic || android !== fcmToken(existing.token)))
        return reply({ error: 'session_topic_changed' }, 409);
      if (android && (!existing || existing.token !== token || Date.parse(existing.expires_at) <= Date.now())) {
        const result = await sendFcm(token, {type:'registration-check'});
        if (!result.validated) return reply({error:'fcm_registration_failed'}, 503);
      }
      const values = { token, expires_at: new Date(Date.now() + 30 * 86400000).toISOString() };
      // Never transfer a token to another account, even on concurrent registration.
      const query = existing
        ? db.from('native_call_devices').update(values).eq('id',existing.id).eq('token',existing.token)
        : db.from('native_call_devices').insert({ ...values, user_id:user.id, session_id:session, app_bundle_id:topic });
      const { data: saved, error } = await query.select('id,message_alerts').single();
      if (error || !saved) return reply({error:'registration_conflict'},409);
      return reply({ ok: true, ...(android ? { deviceId:saved.id, messages:saved.message_alerts } : {}) });
    }
    if (action !== 'send' || typeof body.callId !== 'string' || !UUID.test(body.callId)) return reply({ error: 'request' }, 400);
    if (!fcmConfigured() && !apnsConfig() && !apnsConfig('com.kosolola.app')) return reply({ error: 'not_configured' }, 503);
    const { data: call, error: ce } = await db.from('calls').select('id,status,initiator_id,created_at,type,is_group_call').eq('id', body.callId).maybeSingle();
    if (ce) throw ce;
    if (!call || !activeCall(call, user.id)) return reply({ error: 'call_unavailable' }, 403);
    const { data: people, error: pe } = await db.from('call_participants').select('user_id').eq('call_id', call.id).eq('status', 'ringing').neq('user_id', user.id);
    if (pe) throw pe;
    let sent = 0;
    for (const person of people ?? []) {
      const { data: devices, error: de } = await db.from('native_call_devices').select('id,app_bundle_id,token').eq('user_id', person.user_id).gt('expires_at', new Date().toISOString()).limit(10);
      if (de) throw de;
      for (const device of devices ?? []) {
        if (!appTopic(device.app_bundle_id)) continue;
        if (fcmToken(device.token) ? !fcmConfigured() : !apnsConfig(device.app_bundle_id)) continue;
        const { data: claimed, error: claimError } = await db.rpc('claim_kosolola_call_push', { p_call: call.id, p_device: device.id, p_caller: user.id });
        if (claimError) throw claimError;
        if (!claimed || !appTopic(claimed.topic)) continue;
        if (claimed.topic === 'com.kosolola.app' && fcmToken(claimed.token)) {
          try {
            const result = await sendFcm(claimed.token, {type:'incoming-call', deviceId:device.id,
              callId:call.id, expiresAt:Date.parse(call.created_at)+90000});
            if (result.sent) sent++;
            if (result.expired) await db.from('native_call_devices').delete().eq('id',device.id).eq('token',claimed.token);
          } catch { console.warn('KOSOLOLA Android call delivery unavailable'); }
          continue;
        }
        if (!deviceToken(claimed.token)) continue;
        const { token, topic: claimedTopic } = claimed;
        try {
          // The original locked claim rechecks session, recipient, block and call eligibility.
          // Fetch the VoIP token after the claim for the recipient's verified bundle.
          if (appTopic(claimedTopic) && !call.is_group_call && deviceToken(claimed.voip_token)) {
            const voip = await sendVoipAlert(claimed.voip_token, call.id, Date.parse(call.created_at)+90000, call.type==='video', claimedTopic, claimed.ring_ticket).catch(() => ({sent:false, expired:false}));
            if(voip.sent) {sent++; continue;}
            if(voip.expired) await db.from('native_call_devices').update({voip_token:null}).eq('id',device.id).eq('voip_token',claimed.voip_token);
          }
          const result = await sendCallAlert(token, call.id, Date.parse(call.created_at) + 90000, claimedTopic);
          if (result.sent) sent++;
          if (result.expired) await db.from('native_call_devices').delete().eq('id', device.id).eq('token', token).eq('app_bundle_id', claimedTopic);
        } catch { console.warn('Native call alert delivery unavailable'); }
      }
    }
    return reply({ ok: true, sent });
  } catch { return reply({ error: 'unavailable' }, 500); }
});
