import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
import { randomUUID, randomBytes, createHmac } from 'node:crypto';
import assert from 'node:assert/strict';

// In-memory only. Uses the repository's real issuer, quotas and original
// membership predicate. Auth and media are fixtures, not remote sessions.
const db=new PGlite({extensions:{pgcrypto}});
const get=async (sql,args=[]) => (await db.query(sql,args)).rows[0];
const read=file=>readFileSync(new URL('../supabase/migrations/'+file,import.meta.url),'utf8');
const base=read('20261107211714_controlled_invitation_campaigns.sql');
const nativeRoom=read('20261214163544_mokubico_sala_invites.sql');
const acceptNative=nativeRoom.slice(nativeRoom.indexOf('create function private.mokubico_respond_to_sala_invite'),nativeRoom.indexOf('create function public.mokubico_invite_to_sala'));
const original=(a,b)=>base.slice(base.indexOf('CREATE FUNCTION private.'+a),base.indexOf('CREATE FUNCTION private.'+b));
const actor=randomUUID(),issuer=randomUUID(),screen=randomUUID(),campaign=randomUUID(),trusted=randomUUID(),other=randomUUID();
const hash=()=>randomBytes(32).toString('hex');
const secret=hash(),tag=hash(),tokenHash=hash();
try {
await db.exec(`
 create schema auth; create schema extensions; create schema private;
 create extension pgcrypto with schema extensions;
 create role anon; create role authenticated;
 create table public.profiles(id uuid primary key,referral_code text);
 create table public.mvp_candidates(access_code text);
 create table auth.users(id uuid primary key, email text,created_at timestamptz default now(),last_sign_in_at timestamptz default now(),deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean default false,email_confirmed_at timestamptz default now());
 create function auth.uid() returns uuid language sql as $$select current_setting('test.caller')::uuid$$;
 create table public.user_invitations(code text primary key,invited_by uuid,recipient_email text,request_id uuid,created_at timestamptz,expires_at timestamptz,used_at timestamptz,used_by uuid);
 ${base.slice(base.indexOf('CREATE TABLE public.invitation_campaigns'),base.indexOf('-- Do not let expired'))}
 alter table public.invitation_campaigns add column promoter_id uuid;
 create table public.social_initiatives(campaign_id uuid);
 create table private.trusted_invitations(id uuid primary key,created_by uuid,used_by uuid,token_hash text,expires_at timestamptz,used_at timestamptz,revoked_at timestamptz);
 create table private.trusted_accounts(user_id uuid,invitation_id uuid);
 create function private.trusted_admin_active(uuid) returns boolean language sql as $$select $1='${issuer}'::uuid$$;
 create table public.mokubico_conversas(id uuid primary key default gen_random_uuid(),host_id uuid,space text,title text,livekit_room_name text,media_enabled boolean,status text default 'live',started_at timestamptz default now(),ended_at timestamptz);
 create table public.mokubico_sala_invites(conversa_id uuid,user_id uuid,title text,status text default 'pending',resolved_at timestamptz,primary key(conversa_id,user_id));
 create table public.mokubico_conversa_guests(conversa_id uuid,user_id uuid,primary key(conversa_id,user_id));
 create table public.blocked_users(blocker_id uuid,blocked_id uuid);
 ${original('invitation_campaign_eligible','save_invitation_campaign').replace('invitation_campaign_eligible(','invitation_campaign_eligible_before_social(')}
 create function private.invitation_campaign_eligible(uuid,uuid) returns boolean language sql as $$select private.invitation_campaign_eligible_before_social($1,$2)$$;
 ${original('issue_campaign_invitation','list_invitation_campaigns')}
 ${base.slice(base.indexOf('CREATE FUNCTION private.campaign_token_authorized'),base.indexOf('-- API wrappers'))}
 ${acceptNative}
 grant usage on schema private to authenticated;
 set test.caller='${actor}';
 insert into public.profiles(id) values ('${actor}'),('${other}'),('${screen}'),('${issuer}');
 insert into auth.users(id) select id from public.profiles;
 insert into public.invitation_campaigns(id,name,status,starts_at,ends_at,max_per_user,max_total,active_within_days,min_account_days,invite_ttl_hours,created_at,created_by)
 values('${campaign}','Réveillon 2027','active',now()-interval '1 day',now()+interval '2 days',5,1250,1,0,36,now()-interval '1 day','${issuer}');
 insert into private.trusted_invitations values('${trusted}','${issuer}','${actor}','${tokenHash}',now()+interval '5 hours',now(),null);
 insert into private.trusted_accounts values('${actor}','${trusted}');
`);
await db.exec(read('20261230022800_guest_check_reveillon.sql'));
const proof=(token=tokenHash,deadline=Math.floor(Date.now()/1000)+1000)=>tag+'.'+deadline+'.'+createHmac('sha256',Buffer.from(secret,'hex')).update('ci27|'+tag+'|'+token+'|'+deadline).digest('hex');
const receive=async (ticket=null,open=false)=>(await get('select public.ci27_receive($1,$2) as result',[ticket,open])).result;
await assert.rejects(receive(proof()),/event_unavailable/);
await db.exec(`insert into private.ci27_setup(campaign,issuer,screen,proof_key,enabled) values('${campaign}','${issuer}','${screen}',decode('${secret}','hex'),true);set role authenticated`);
await assert.rejects(get('select * from private.ci27_setup'),/permission denied/);
await assert.rejects(receive(),/guest_check_required/);
await assert.rejects(receive(proof(hash())),/guest_check_required/);
await assert.rejects(receive(proof(tokenHash,1000000000)),/guest_check_required/);
await db.exec(`set test.caller='${other}'`);
await assert.rejects(receive(proof()),/guest_check_required/);
await db.exec(`reset role;set test.caller='${actor}';update public.invitation_campaigns set max_total=4`);
await assert.rejects(receive(proof()),/Limite total/);
assert.equal((await get('select count(*)::int n from private.ci27_hosts')).n,0);
assert.equal((await get('select count(*)::int n from public.user_invitations')).n,0);
await db.exec('update public.invitation_campaigns set max_total=1250;set role authenticated');
const tickets=await receive(proof());
assert.equal(tickets.tickets.length,5);
assert.equal(new Set(tickets.tickets.map(t=>t.code)).size,5);
assert.equal(tickets.venue,'reserved');
assert(!JSON.stringify(tickets).includes(screen));
assert.deepEqual(await receive(proof()),tickets);
assert.deepEqual(await receive(),tickets);
await db.exec('reset role');
assert.equal((await get('select count(*)::int n from public.user_invitations')).n,5);
await db.exec(`update public.user_invitations set used_at=now(),used_by='${other}' where code='${tickets.tickets[0].code}'`);
const started=await receive(null,true);
assert.equal(started.tickets[0].code,null);
assert.equal((await receive(null,true)).room,started.room);
assert.deepEqual((await db.query('select user_id,status from public.mokubico_sala_invites')).rows,[{user_id:other,status:'pending'}]);
assert.equal((await get('select count(*)::int n from public.mokubico_conversa_guests')).n,0);
const as=async person=>db.query("select set_config('test.caller',$1,false)",[person]);
const booth=async (action,room=started.room)=>(await get('select public.ci27_booth($1,$2) result',[action,room])).result;
const accept=async ()=>(await get('select private.mokubico_respond_to_sala_invite($1,true) ok',[started.room])).ok;
const count=async ()=>(await get('select count(*)::int n from public.mokubico_conversa_guests')).n;
await assert.rejects(booth('list'),/operator_only/);
await as(issuer);
assert.equal(await accept(),false);
await assert.rejects(db.query('insert into public.mokubico_conversa_guests values($1,$2)',[started.room,issuer]),/event_admission_unavailable/);
await as(other);
assert.equal(await accept(),true);
assert.equal(await accept(),true);
await assert.rejects(booth('start'),/operator_only/);
await as(screen);
await db.exec('set role authenticated');
const listing=await booth('list',null);
assert.equal(listing.rooms.length,1);
assert.deepEqual(Object.keys(listing.rooms[0]).sort(),['code','guests','id']);
assert.equal(listing.rooms[0].guests,1);
await assert.rejects(booth('start',randomUUID()),/room_unavailable/);
assert((await booth('start')).media.startsWith('mok-'));
assert.deepEqual(await booth('start'),await booth('check'));
await db.exec('reset role');
assert.equal(await count(),2);
await as(actor);
for (const ticket of tickets.tickets.slice(1)) {
 const guest=randomUUID();
 await db.query('insert into public.profiles(id) values($1)',[guest]);
 await db.query('insert into auth.users(id) values($1)',[guest]);
 await db.query('update public.user_invitations set used_at=now(),used_by=$1 where code=$2',[guest,ticket.code]);
 await receive(null,true);
 await as(guest);
 assert.equal(await accept(),true);
 await as(actor);
}
assert.equal(await count(),6);
assert.equal((await get('select count(*)::int n from public.mokubico_sala_invites')).n,5);
await as(screen);
assert.equal((await booth('list')).rooms[0].guests,5);
await booth('stop');
assert.equal(await count(),5);
await assert.rejects(booth('check'),/room_unavailable/);
assert.equal((await get('select status from public.mokubico_conversas')).status,'live');
await db.query('insert into public.blocked_users values($1,$2)',[other,screen]);
assert.equal((await booth('list')).rooms.length,0);
await assert.rejects(booth('start'),/room_unavailable/);
await db.exec('delete from public.blocked_users');
await as(actor);
await db.exec('update public.invitation_campaign_members set revoked_at=now()');
await assert.rejects(receive(),/event_unavailable/);
if(process.argv.includes('--capacity')) {
  for(let index=1;index<=250;index++) {
    const id=randomUUID(),invite=randomUUID(),guest=hash(),digest=hash();
    const until=Math.floor(Date.now()/1000)+1200;
    const attestation=guest+'.'+until+'.'+createHmac('sha256',Buffer.from(secret,'hex')).update('ci27|'+guest+'|'+digest+'|'+until).digest('hex');
    await db.exec(`insert into public.profiles(id) values('${id}'); insert into auth.users(id) values('${id}');
      insert into private.trusted_invitations values('${invite}','${issuer}','${id}','${digest}',now()+interval '6 hours',now(),null);
      insert into private.trusted_accounts values('${id}','${invite}');set test.caller='${id}';`);
    if(index===250) await assert.rejects(receive(attestation),/quota_unavailable/);
    else assert.equal((await receive(attestation)).tickets.length,5);
  }
  assert.equal((await get('select count(distinct code)::int n from public.user_invitations')).n,1250);
  assert.equal((await get('select count(*)::int n from private.ci27_hosts')).n,250);
  console.log('250 titulares, 1250 acessos individuais e 250 reservas para a mesma conta técnica. 251.º recusado.');
}
console.log('Guest Check / activated account / native quota rollback / five stable links / five native acceptances without contacts / screen selection and stop / blocking / revocation: OK');
} finally { await db.close(); }
