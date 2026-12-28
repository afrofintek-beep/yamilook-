import { fcmConfigured, fcmToken, sendFcm } from '../native-call-push/fcm.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.90.1';
import { apnsConfig, sendMessageAlert } from '../native-call-push/apns.ts';
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
Deno.serve(async req => {
 if(req.method!=='POST') return new Response(null,{status:405});
 try {
  const raw=await req.text();
  if(raw.length>256) return new Response(null,{status:413});
  const {nonce}=JSON.parse(raw);
  if(typeof nonce!=='string'||!uuid.test(nonce)) return new Response(null,{status:400});
  if(!fcmConfigured() && !apnsConfig('com.kosolola.app')) return new Response(null,{status:503});
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
  const {data,error}=await db.rpc('claim_kosolola_message_push',{p_nonce:nonce});
  if(error) throw error;
  // A random, expiring, single-use DB capability is the only way to claim a batch.
  if(!data?.length) return new Response(null,{status:204});
  let sent=0;
  // Parallel bounded batches, at-most-once; APNs collapse ID de-duplicates a message.
  for(let i=0;i<data.length;i+=10) await Promise.all(data.slice(i,i+10).map(async (row:{message_id:string;conversation_id:string;device_id:string;token:string})=>{
   try {
    const result=fcmToken(row.token)
      ? await sendFcm(row.token,{type:'new-message',deviceId:row.device_id,messageId:row.message_id,conversationId:row.conversation_id})
      : await sendMessageAlert(row.token,row.message_id,row.conversation_id);
    if(result.sent) sent++;
    if(result.expired) await db.from('native_call_devices').delete().eq('id',row.device_id).eq('token',row.token).eq('app_bundle_id','com.kosolola.app');
   } catch {console.warn('KOSOLOLA message push delivery unavailable');}
  }));
  return Response.json({sent});
 } catch {return new Response(null,{status:500});}
});
