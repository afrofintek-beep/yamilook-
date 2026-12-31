import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec(`create role anon;create role authenticated;create schema auth;create schema private;
create table public.invitation_campaigns(id uuid default gen_random_uuid(),name text default 'Benvindo 2027',status text default 'active',max_per_user int default 5,max_total int default 1250,starts_at timestamptz default now()-interval '1 hour',ends_at timestamptz default '2099-01-02T23:00Z');
create table public.user_invitations(campaign_id uuid,invited_by uuid,request_id uuid,created_at timestamptz default clock_timestamp(),used_at timestamptz,expires_at timestamptz default now()+interval '1 hour',code text default gen_random_uuid()::text);
create table public.actors(id uuid default gen_random_uuid(),allowed boolean default true);
insert into public.actors default values;insert into public.invitation_campaigns default values;
create function auth.uid() returns uuid language sql as $$select id from public.actors$$;
create function private.invitation_campaign_eligible(uuid,uuid) returns boolean language sql as $$select allowed from public.actors$$;
create function private.issue_campaign_invitation(uuid,uuid,text) returns void language plpgsql as $$begin
if (select count(*) from public.user_invitations)>=(select max_total from public.invitation_campaigns) then raise exception 'max';end if;
insert into public.user_invitations(campaign_id,invited_by,request_id) values($1,auth.uid(),$2);end$$;`)
// Shift the fixed event cutoff for isolated tests after January 2027.
await db.exec(readFileSync('supabase/migrations/20261227163000_benvindo_five.sql','utf8').replace('2027-01-03 00:00+01','2099-01-03 00:00+01'))
const get=async()=> (await db.query('select public.benvindo_2027_five() a')).rows[0].a
const [a,b]=await Promise.all([get(),get()]);assert.deepEqual(a,b);assert.equal(new Set(a.map(x=>x.code)).size,5)
await db.exec('update public.user_invitations set used_at=now() where code=(select code from public.user_invitations limit 1)')
assert.equal((await get()).filter(t=>!t.code).length,1)
await db.exec('update public.actors set allowed=false');await assert.rejects(get)
await db.exec('update public.actors set allowed=true,id=gen_random_uuid();update public.invitation_campaigns set max_total=8');await assert.rejects(get)
assert.equal((await db.query('select count(*)::int n from public.user_invitations')).rows[0].n,5)
await db.exec('update public.invitation_campaigns set status=\'suspended\'');await assert.rejects(get)
await db.exec("update public.invitation_campaigns set status='active',max_total=1250")
for(let i=1;i<250;i++){await db.exec("update public.actors set id=gen_random_uuid()");const cards=await get();assert.equal(cards.length,5)}
assert.equal((await db.query("select count(distinct code)::int as n from public.user_invitations")).rows[0].n,1250)
await db.exec("update public.actors set id=gen_random_uuid()");await assert.rejects(get)
await db.exec('set role anon');await assert.rejects(get)
console.log('PASS');await db.close()
