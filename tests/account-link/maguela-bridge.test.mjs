import test from 'node:test';import assert from 'node:assert/strict';
import {createBridge} from '../../supabase/functions/maguela-identity-bridge/handler.ts';
const uid='00000000-0000-4000-8000-000000000001',challenge='a'.repeat(64);
const confirmation='b'.repeat(64), staged={linked:false,pending:true,confirmation};
const valid={action:'confirm',consent:true,challenge};
const req=(data)=>new Request('https://example.invalid',{method:'POST',body:JSON.stringify(data)});
function fixture(patch={}){const calls=[];const handler=createBridge({enabled:()=>true,managementEnabled:()=>false,liveSession:async()=>true,status:async()=>({linked:false}),revoke:async()=>({revoked:true}),authenticate:async()=>uid,eligible:async()=>true,redeem:async(...args)=>{calls.push(args);return staged},...patch});return {handler,calls}}
test('disabled by default blocks redemption',async()=>{const {handler,calls}=fixture({enabled:()=>false});assert.equal((await handler(req(valid))).status,503);assert.equal(calls.length,0)});
test('consent and valid challenge required; supplied subject rejected',async()=>{const {handler,calls}=fixture();for(const data of [{...valid,consent:false},{...valid,challenge:'invalid'},{...valid,subject:uid},{...valid,consent:'true'}])assert.equal((await handler(req(data))).status,400);assert.equal(calls.length,0)});
test('requires authenticated and eligible account',async()=>{for(const patch of [{authenticate:async()=>{throw Error()}},{eligible:async()=>false}]){const {handler,calls}=fixture(patch);assert.equal((await handler(req(valid))).status,403);assert.equal(calls.length,0)}});
test('only server-derived subject is forwarded',async()=>{const {handler,calls}=fixture();const res=await handler(req(valid));assert.deepEqual(await res.json(),{ok:true,...staged});assert.deepEqual(calls,[[challenge,uid]]);assert.equal(res.headers.get('cache-control'),'no-store')});
test('rejects partner denial and oversized request',async()=>{const {handler}=fixture({redeem:async()=>null});assert.equal((await handler(req(valid))).status,409);assert.equal((await handler(req({...valid,challenge:'a'.repeat(2000)}))).status,400)});

test('fails closed against legacy or malformed partner replies',async()=>{for(const response of [true,{linked:true},{linked:false,pending:true,confirmation:'invalid'},{linked:false,pending:false,confirmation},{linked:false,pending:true},{linked:true,pending:true,confirmation}]){const {handler}=fixture({redeem:async()=>response});const res=await handler(req(valid));assert.equal(res.status,409);assert.deepEqual(await res.json(),{ok:false,reason:'association_unavailable'});}});
test('does not forward extra partner fields or first challenge',async()=>{const {handler}=fixture({redeem:async()=>({...staged,partnerSubject:uid,challenge,secret:'test-only'})});const res=await handler(req(valid));assert.deepEqual(await res.json(),{ok:true,...staged});assert.equal(res.headers.get('cache-control'),'no-store');});

test('management requires independent enablement and a live session',async()=>{for(const patch of [{managementEnabled:()=>false},{managementEnabled:()=>true,liveSession:async()=>false}]){const {handler}=fixture(patch);const res=await handler(req({action:'status'}));assert.ok([403,503].includes(res.status));}});
test('management derives subject on server and remains available with creation disabled',async()=>{const calls=[];const {handler}=fixture({enabled:()=>false,managementEnabled:()=>true,status:async(...args)=>{calls.push(args);return {linked:true}},revoke:async(...args)=>{calls.push(args);return {revoked:true}}});assert.deepEqual(await (await handler(req({action:'status'}))).json(),{ok:true,linked:true});assert.deepEqual(await (await handler(req({action:'revoke',consent:true}))).json(),{ok:true,revoked:true});assert.deepEqual(calls,[[uid],[uid]]);assert.equal((await handler(req(valid))).status,503);});
test('management rejects supplied identity, missing consent and malformed replies',async()=>{const {handler}=fixture({managementEnabled:()=>true,status:async()=>null,revoke:async()=>null});for(const data of [{action:'status',subject:uid},{action:'revoke',consent:false},{action:'revoke',consent:true,subject:uid}])assert.equal((await handler(req(data))).status,400);assert.equal((await handler(req({action:'status'}))).status,503);assert.equal((await handler(req({action:'revoke',consent:true}))).status,503);});

test('ecosystem login requires separate enablement and explicit consent', async () => {
  const input = { action: 'authorize-login', origin: 'https://maguela.example', challenge, consent: true };
  const { handler: disabled } = fixture();
  assert.equal((await disabled(req(input))).status, 503);
  const calls = [];
  const { handler } = fixture({
    loginEnabled: () => true,
    authorizeLogin: async (_request, ...args) => { calls.push(args); return confirmation; },
  });
  assert.equal((await handler(req({ ...input, consent: false }))).status, 400);
  assert.equal((await handler(req({ ...input, subject: uid }))).status, 400);
  assert.deepEqual(await (await handler(req(input))).json(), { ok: true, code: confirmation });
  assert.deepEqual(calls, [[uid, input.origin, challenge, false]]);
});

test('only KOSOLOLA may request passenger registration with consent', async () => {
  const calls = [];
  const { handler } = fixture({
    loginEnabled: () => true,
    authorizeLogin: async (_request, ...args) => { calls.push(args); return confirmation; },
  });
  const input = { action: 'authorize-login', origin: 'https://maguela.com', challenge, consent: true, createKosololaPassenger: true };
  const send = (body) => {
    const request = req(body);
    request.headers.set('Origin', 'https://kosolola.com');
    return handler(request);
  };
  assert.equal((await handler(req(input))).status, 400);
  assert.equal((await send({ ...input, consent: false })).status, 400);
  assert.equal((await send({ ...input, origin: 'https://operator.example' })).status, 400);
  assert.equal((await send(input)).status, 200);
  assert.deepEqual(calls, [[uid, input.origin, challenge, true]]);
});
