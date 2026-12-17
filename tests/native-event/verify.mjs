import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
const schema=readFileSync(process.argv[2]||'tests/native-event/schema.sql','utf8')
await db.exec('create schema private;create table private.trusted_invitations(id int);insert into private.trusted_invitations values(1)')
await assert.rejects(db.exec(schema),/Trusted invitations present/)
await db.exec('rollback')
assert.equal((await db.query("select to_regnamespace('native_event') as ns")).rows[0].ns,null)
assert.equal((await db.query('select id from private.trusted_invitations')).rows[0].id,1)
await db.exec('drop table private.trusted_invitations')
await db.exec(`create schema auth; create role anon; create role authenticated;create role service_role;
create function auth.uid() returns uuid language sql as 'select current_setting(''test.uid'')::uuid';
create table auth.users(id uuid primary key,raw_app_meta_data jsonb);
create table profiles(id uuid primary key,username text,display_name text,country_code text,onboarding_completed bool,app_tour_completed bool);
create table conversations(id uuid primary key);create table mokubico_conversas(id uuid primary key);
create table conversation_participants(conversation_id uuid,user_id uuid);
create table mokubico_conversa_guests(conversa_id uuid,user_id uuid);
create table messages(conversation_id uuid);create table wallet(id uuid);
grant select on messages,wallet to authenticated;
create policy read on messages for select to authenticated using(true);
create policy read on wallet for select to authenticated using(true);`+readFileSync(process.argv[2]||'tests/native-event/schema.sql','utf8'))
const [ticket,room,chat,a,b]=Array.from({length:5},()=>crypto.randomUUID())
await db.exec(`insert into conversations values('${chat}');insert into mokubico_conversas values('${room}');
insert into messages values('${chat}'),(gen_random_uuid());insert into wallet values(gen_random_uuid());
insert into native_event.session(ticket,room,chat,capacity) values('${ticket}','${room}','${chat}',1);
insert into auth.users values('${a}','{"native_guest":true}'),('${b}','{"native_guest":true}');
set test.uid='${a}';set role authenticated`)
const join=(id,t=ticket)=>db.query('select native_admit($1,$2,$3)',[t,id,'Ana'])
const rows=async table=>(await db.query('select * from '+table)).rows.length
await assert.rejects(join(a),/permission denied/)
const manage=async op=>(await db.query('select native_manage($1) as state',[op])).rows[0].state
await assert.rejects(manage('issue'),/permission denied/)
await db.exec('set role service_role')
assert.equal((await manage('status')).status,'ready')
await assert.rejects(join(a),/closed/)
const first=await manage('issue')
assert.equal(first.ticket,ticket)
assert.deepEqual(await manage('issue'),first)
await assert.rejects(join(a,crypto.randomUUID()),/no rows/)
await join(a)
await assert.rejects(join(b),/closed/)
await db.exec('set role authenticated')
assert.equal(await rows('messages'),1)
assert.equal(await rows('wallet'),0)
await db.exec('set role service_role')
assert.equal((await manage('status')).ticket,null)
assert.equal((await manage('close')).status,'closed')
assert.equal((await manage('issue')).status,'closed')
await db.exec('set role authenticated')
assert.equal(await rows('messages'),0)
await db.exec('reset role;update native_event.session set closed=false,expires=now();set role authenticated')
assert.equal(await rows('messages'),0)
console.log('OK')

