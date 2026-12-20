import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
test('native delivery enforces eligibility, expiry, blocking, session validity, deduplication and rate limit', async () => {
 const db = new PGlite();
 try {
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create table auth.users(id uuid primary key);
 create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
 create table calls(id uuid primary key,initiator_id uuid,status text,created_at timestamptz);
 create table call_participants(call_id uuid,user_id uuid,status text);
 create table blocked_users(blocker_id uuid,blocked_id uuid);`);
 await db.exec(await readFile('supabase/migrations/20261220213016_native_call_push.sql','utf8'));
 await db.exec(`insert into auth.users values('${id(1)}'),('${id(2)}');
 insert into auth.sessions values('${id(3)}','${id(2)}',null);
 insert into native_call_devices values('${id(4)}','${id(2)}','${id(3)}','${'a'.repeat(64)}',now()+interval '1 day');`);
 const call = async n => {
 await db.query('insert into calls values($1,$2,$3,now())',[id(n),id(1),'ringing']);
 await db.query('insert into call_participants values($1,$2,$3)',[id(n),id(2),'ringing']);
 };
 const claim = async (n,caller=1) => {
   await db.exec('set role service_role');
   try { return (await db.query('select claim_native_call_push($1,$2,$3) as token',[id(n),id(4),id(caller)])).rows[0].token; }
   finally { await db.exec('reset role'); }
 };
 assert.equal((await db.query("select has_table_privilege('service_role','auth.sessions','select') as allowed")).rows[0].allowed,false);
 await call(10);assert.equal(await claim(10,2),null);assert.equal(await claim(10),'a'.repeat(64));assert.equal(await claim(10),null);
 await call(11);await db.exec("update calls set status='ended' where id='"+id(11)+"'");assert.equal(await claim(11),null);
 await call(12);await db.exec("update calls set created_at=now()-interval '2 minutes' where id='"+id(12)+"'");assert.equal(await claim(12),null);
 await call(13);await db.exec(`insert into blocked_users values('${id(2)}','${id(1)}')`);assert.equal(await claim(13),null);
 await db.exec('delete from blocked_users');await db.exec("update auth.sessions set not_after=now()-interval '1 second'");assert.equal(await claim(13),null);
 await db.exec('update auth.sessions set not_after=null');
 for(const n of [14,15,16,17]) {await call(n);assert.equal(await claim(n),'a'.repeat(64));}
 await call(18);assert.equal(await claim(18),null);
 assert.equal((await db.query("select has_table_privilege('authenticated','native_call_devices','select') as allowed")).rows[0].allowed,false);
 assert.equal((await db.query("select has_function_privilege('anon','claim_native_call_push(uuid,uuid,uuid)','execute') as allowed")).rows[0].allowed,false);
 await db.exec(`delete from auth.sessions where id='${id(3)}'`);
 assert.equal((await db.query('select count(*)::int as n from native_call_devices')).rows[0].n,0);
 } finally { await db.close(); }
});
