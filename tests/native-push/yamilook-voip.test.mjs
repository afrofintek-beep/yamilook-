// Node 22.13+; no requests to Apple or real credentials.
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

test('VoIP follows recipient bundle, rejects expired invites and keeps messages separate',async()=>{
 const source=readFileSync('supabase/functions/native-call-push/apns.ts','utf8');
 const mock=`
 const Deno={env:{get:key=>key}};
 const importPKCS8=async key=>key;
 class SignJWT {
   setProtectedHeader(){return this}
   setIssuer(){return this}
   setIssuedAt(){return this}
   sign(key){return Promise.resolve(key)}
 }
 export const requests=[], bodies=[];
 const fetch=async (_,opts)=>{requests.push(opts.headers);bodies.push(JSON.parse(opts.body));return {ok:true}};
 `;
 const code=mock+stripTypeScriptTypes(source).replace(/^import .*jose.*$/m,'');
 const {requests,bodies,sendVoipAlert,sendMessageAlert}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const token='a'.repeat(64);
 for(const topic of ['com.yamilook.app','com.kosolola.app','com.yamilook.app']){
   const result=await sendVoipAlert(token,'call',Date.now()+90000,false,topic);
   assert.equal(result.sent,true);
   const h=requests.at(-1);
   assert.equal(h['apns-topic'],topic+'.voip');
   assert.equal(h['apns-push-type'],'voip');
   assert.equal(h['apns-expiration'],'0');
   assert.equal(h.authorization,'bearer '+(topic==='com.yamilook.app'?'':'KOSOLOLA_')+'APNS_PRIVATE_KEY');
 }
 await sendVoipAlert(token,'call',Date.now()-1,true,'com.yamilook.app');
 await sendVoipAlert('invalid','call',Date.now()+90000,true,'com.yamilook.app');
 assert.equal(requests.length,3);
 for(const topic of ['com.kosolola.app','com.yamilook.app']){
   await sendVoipAlert(token,'call',Date.now()+90000,false,topic,'receipt');
   assert.equal(bodies.at(-1).ringTicket,topic==='com.kosolola.app'?'receipt':undefined);
   assert.equal(bodies.at(-1).callId,'call');
 }
 assert.equal(bodies[1].ringTicket,undefined);
 await sendMessageAlert(token,'msg','conversation');
 assert.equal(requests.at(-1)['apns-topic'],'com.kosolola.app');
});
