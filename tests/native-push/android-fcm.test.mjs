import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

const source = readFileSync('supabase/functions/native-call-push/fcm.ts','utf8');
const code = stripTypeScriptTypes(source).replace(/^import .*google-auth-library.*$/m,'');
const setup = `
export const requests = [], config = {}, responses = [];
const Deno = {env:{get: key => config[key]}};
class JWT { async getAccessToken(){ return {token:'test'}; } }
const fetch = async (url,options) => {
  requests.push({url, ...JSON.parse(options.body)});
  return responses.shift() ?? new Response('{}',{status:200});
};
`;
const api = await import('data:text/javascript;base64,' + Buffer.from(setup+code).toString('base64'));
const token='fcm:MiXeD_'+ 'abc:xyz-'.repeat(13);
const deviceId='device';
const msg={type:'new-message',messageId:'msg',conversationId:'chat',deviceId,content:'private text',sender:'name'};

test('registration only validates, is environment-bound and preserves case',async()=>{
  const event={type:'registration-check'};
  api.config.SUPABASE_URL='https://rfayqekonkovfbkwjjum.supabase.co';
  const secret=project=>JSON.stringify({type:'service_account',client_email:'test@'+project+'.iam.gserviceaccount.com',
    project_id:project,private_key:'BEGIN PRIVATE KEY (fixture)'});
  api.config.KOSOLOLA_FCM_SERVICE_ACCOUNT=secret('kosolola-android-staging');
  assert.equal((await api.sendFcm(token,event)).validated,false);
  assert.equal(api.requests.length,0);
  api.config.KOSOLOLA_FCM_SERVICE_ACCOUNT=secret('kosolola-android-production');
  assert.deepEqual(await api.sendFcm(token,event),{sent:false,expired:false,validated:true});
  const r=api.requests.at(-1);
  assert.equal(r.validate_only,true);
  assert.equal(r.message.token,token.slice(4));
  assert.equal(r.message.android.restricted_package_name,'com.kosolola.app');
  assert.equal(r.url,'https://fcm.googleapis.com/v1/projects/kosolola-android-production/messages:send');
});
test('no sender, content or system notification payload; no APNs token sent to Google',()=>{
  assert.equal(api.buildEnvelope('a'.repeat(64),msg),null);
  assert.equal(api.buildEnvelope('fcm:short',msg),null);
  const envelope=api.buildEnvelope(token,msg);
  assert.deepEqual(envelope.message.data,{type:'new-message',messageId:'msg',conversationId:'chat',deviceId});
  assert.equal(envelope.message.notification,undefined);
  assert.equal(envelope.validate_only,false);
});
test('incoming calls have high priority and a bounded lifetime',()=>{
  const now=Date.now();
  const call=ms=>api.buildEnvelope(token,{type:'incoming-call',callId:'call',expiresAt:now+ms,deviceId},now);
  assert.equal(call(-1),null);
  assert.equal(call(99000),null);
  assert.equal(call(90000).message.android.ttl,'30s');
  assert.equal(call(3000).message.android.ttl,'3s');
  assert.equal(call(5000).message.android.priority,'HIGH');
  assert.equal(typeof call(3000).message.data.expiresAt,'string');
});
test('only explicit UNREGISTERED invalidates a token',async()=>{
  for (const [status,code,expired] of [[403,'SENDER_ID_MISMATCH',false],[404,'OTHER',false],[404,'UNREGISTERED',true]]) {
    api.responses.push(Response.json({error:{details:[{'@type':'type.googleapis.com/google.firebase.fcm.v1.FcmError',errorCode:code}]}},{status}));
    const result=await api.sendFcm(token,msg);
    assert.equal(result.sent,false);
    assert.equal(result.expired,expired);
  }
});

test('Android client retains token case, binds device, parses FCM strings and revokes locally on sign-out',async()=>{
  const client=stripTypeScriptTypes(readFileSync('src/features/native-push/client.ts','utf8'))
    .replace(/^import .*$/gm,'').replaceAll('import.meta.env.', 'env.')
    .replace("await import('@capacitor/core')","core");
  const mocked=`
    const env={VITE_KOSOLOLA_ANDROID:'true',VITE_KOSOLOLA_FCM:'true'};
    export const requests=[], changes=[], registration='MixedCASE:xyz_'+'R'.repeat(122);
    const Capacitor={getPlatform:()=> 'android',isPluginAvailable:n=>n==='PushNotifications'};
    const core={registerPlugin:()=>({configure:async o=>changes.push(o)})};
    const localStorage={setItem(k,v){this[k]=v},getItem(k){return this[k]},removeItem(k){delete this[k]}};
    const events={};
    const PushNotifications={
      addListener:async(k,f)=>{events[k]=f;return {remove:async()=>delete events[k]}},
      register:async()=>events.registration({value:registration}),unregister:async()=>{},
      requestPermissions:async()=>({receive:'granted'}),removeAllDeliveredNotifications:async()=>{}
    };
    const supabase={
      auth:{getSession:async()=>({data:{session:{user:{id:'a'},access_token:'session'}}})},
      functions:{invoke:async(name,{body})=>{requests.push(body);return {data:{ok:true,deviceId:'device'}}}}
    };
  `;
  const app=await import('data:text/javascript;base64,'+Buffer.from(mocked+client).toString('base64'));
  await app.enableNativePush('a');
  assert.deepEqual(app.requests[0],{action:'kosolola-subscribe',platform:'android',expectedUserId:'a',token:app.registration});
  assert.deepEqual(app.changes[0],{deviceId:'device',messages:false});
  const alert={type:'incoming-call',callId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',expiresAt:String(Date.now()+30000)};
  assert.equal(app.validCallAlert(alert),true);
  assert.equal(app.validCallAlert({...alert,expiresAt:'123'}),false);
  await app.nativeApi({action:'message-preference',enabled:true,expectedUserId:'a'});
  assert.deepEqual(app.changes.at(-1),{deviceId:'device',messages:true});
  await app.disableNativePush();
  assert.equal(app.changes.at(-1).deviceId,undefined);
  assert.equal(app.wantsNativePush('a'),false);
  assert.equal(app.requests.at(-1).action,'kosolola-remove');
});
