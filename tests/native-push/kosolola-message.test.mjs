import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const id=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
test('KOSOLOLA outbox: opt-in, tenant isolation, mute, block, recipient membership, revoked session, deletion, single-use claim',async()=>{
const db=new PGlite();
try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
 create table calls(id uuid primary key,initiator_id uuid,status text,created_at timestamptz);
 create table call_participants(call_id uuid,user_id uuid,status text);
 create table blocked_users(blocker_id uuid,blocked_id uuid);
 create table messages(id uuid primary key,conversation_id uuid,sender_id uuid,is_deleted boolean default false,created_at timestamptz default now(),expires_at timestamptz);
 create table conversation_participants(conversation_id uuid,user_id uuid,is_muted boolean default false,last_read_at timestamptz);
 `);
 await db.exec(await readFile('supabase/migrations/20261220213016_native_call_push.sql','utf8'));
 await db.exec(await readFile('supabase/migrations/20261222054703_kosolola_native_call_push.sql','utf8'));
 await db.exec(await readFile('supabase/migrations/20261222061921_kosolola_message_callkit.sql','utf8'));
 await db.exec(await readFile('supabase/migrations/20261228095000_kosolola_android_fcm.sql','utf8'));
 await db.exec(`insert into auth.users values('${id(1)}'),('${id(2)}'),('${id(3)}');
 insert into auth.sessions values('${id(4)}','${id(2)}',null),('${id(5)}','${id(2)}',null),('${id(6)}','${id(3)}',null);
 insert into native_call_devices(id,user_id,session_id,token,expires_at,app_bundle_id,message_alerts) values
 ('${id(7)}','${id(2)}','${id(4)}','${'a'.repeat(64)}',now()+interval '1 day','com.kosolola.app',true),
 ('${id(8)}','${id(2)}','${id(5)}','${'b'.repeat(64)}',now()+interval '1 day','com.yamilook.app',false),
 ('${id(9)}','${id(3)}','${id(6)}','${'c'.repeat(64)}',now()+interval '1 day','com.kosolola.app',false);
 insert into conversation_participants(conversation_id,user_id) values('${id(10)}','${id(1)}'),('${id(10)}','${id(2)}'),('${id(10)}','${id(3)}');
 `);
 const insert=async n=>db.query('insert into messages(id,conversation_id,sender_id) values($1,$2,$3)',[id(n),id(10),id(1)]);
 const claim=async n=>{
 await db.query("insert into kosolola_push_private.worker_nonce values($1,now()+interval '30 seconds')",[id(n)]);
 await db.exec('set role service_role');
 try{
 const result=(await db.query('select * from claim_kosolola_message_push($1)',[id(n)])).rows;
 assert.equal((await db.query('select * from claim_kosolola_message_push($1)',[id(n)])).rows.length,0);
 return result;
 }finally{await db.exec('reset role');}
 };
 await insert(20);
 const first=await claim(100);
 assert.deepEqual(first,[{message_id:id(20),conversation_id:id(10),device_id:id(7),token:'a'.repeat(64)}]);
 const androidToken = 'fcm:AbCdEF_123:' + 'R'.repeat(96);
 await assert.rejects(db.query('update native_call_devices set token=$1 where id=$2',[androidToken,id(8)]));
 await db.query('update native_call_devices set token=$1 where id=$2',[androidToken,id(7)]);
 await assert.rejects(db.query('update native_call_devices set voip_token=$1 where id=$2',['d'.repeat(64),id(7)]));
 await insert(26);
 assert.deepEqual(await claim(106),[{message_id:id(26),conversation_id:id(10),device_id:id(7),token:androidToken}]);
 await db.query("insert into calls values($1,$2,'ringing',now())",[id(27),id(1)]);
 await db.query("insert into call_participants values($1,$2,'ringing')",[id(27),id(2)]);
 const ring = async () => (await db.query("select claim_kosolola_call_push($1,$2,$3) as item",[id(27),id(7),id(1)])).rows[0].item;
 assert.equal((await ring()).token,androidToken);
 assert.equal(await ring(),null);
 await insert(21);await db.exec(`update conversation_participants set is_muted=true where user_id='${id(2)}'`);assert.equal((await claim(101)).length,0);
 await db.exec('update conversation_participants set is_muted=false');
 await insert(22);await db.exec(`insert into blocked_users values('${id(2)}','${id(1)}')`);assert.equal((await claim(102)).length,0);
 await db.exec('delete from blocked_users');
 await insert(23);await db.exec(`update auth.sessions set not_after=now()-interval '1 second' where id='${id(4)}'`);assert.equal((await claim(103)).length,0);
 await db.exec('update auth.sessions set not_after=null');
 await insert(24);await db.exec(`update messages set is_deleted=true where id='${id(24)}'`);assert.equal((await claim(104)).length,0);
 await insert(25);await db.exec(`delete from conversation_participants where user_id='${id(2)}'`);assert.equal((await claim(105)).length,0);
 assert.equal((await db.query("select has_function_privilege('authenticated','claim_kosolola_message_push(uuid)','execute') as allowed")).rows[0].allowed,false);
 await assert.rejects(db.exec(`update native_call_devices set message_alerts=true where id='${id(8)}'`));
}finally{await db.close();}
});
