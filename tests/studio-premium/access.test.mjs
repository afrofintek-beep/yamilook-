import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('studio grants are isolated, administrator-only and audited',async()=>{
 const db=new PGlite();
 const uid=n=>'00000000-0000-4000-8000-00000000000'+n;
 try{
 await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function public.account_current_session_id() returns uuid language plpgsql as $$begin if auth.uid() is null or current_setting('test.live',true)<>'yes' then raise exception 'revoked'; end if; return auth.uid(); end$$;
 create function public.has_role(id uuid,r text) returns boolean language sql as $$select id='${uid(1)}'::uuid and r='admin'$$;
 grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
 insert into auth.users values('${uid(1)}'),('${uid(2)}'),('${uid(3)}');`);
 await db.exec(readFileSync('supabase/studio-premium/access.sql','utf8'));
 const as=async(n,live='yes')=>db.exec(`reset role;select set_config('test.uid','${uid(n)}',false),set_config('test.live','${live}',false);set role authenticated;`);
 await db.exec('set role anon');await assert.rejects(()=>db.query('select * from public.studio_access'));
 await as(2);
 await db.query("insert into public.studio_access(user_id) values($1)",[uid(2)]);
 await db.query("insert into public.studio_access(user_id) values($1) on conflict do nothing",[uid(2)]);
 await assert.rejects(()=>db.query("insert into public.studio_access(user_id,state,plan,expires_at,reason) values($1,'approved','trial',now()+interval '7 days','self')",[uid(3)]));
 await db.query("update public.studio_access set state='approved',plan='trial',expires_at=now()+interval '7 days',reason='self' where user_id=$1",[uid(2)]);
 assert.equal((await db.query('select state from public.studio_access')).rows[0].state,'pending');
 assert.equal((await db.query('select * from public.studio_access_audit')).rows.length,0);
 await as(1);
 await db.query("update public.studio_access set state='approved',plan='trial',expires_at=now()+interval '7 days',reason='approved' where user_id=$1",[uid(2)]);
 assert.equal((await db.query('select * from public.studio_access_audit')).rows.length,2);
 await assert.rejects(()=>db.query("update public.studio_access set plan='premium' where user_id=$1",[uid(2)]));
 await as(3);assert.equal((await db.query('select * from public.studio_access')).rows.length,0);
 await as(2);assert.equal((await db.query('select state from public.studio_access')).rows[0].state,'approved');
 await as(1);await db.query("update public.studio_access set state='revoked',plan=null,expires_at=null,reason='revoked' where user_id=$1",[uid(2)]);
 await as(2);assert.equal((await db.query('select state from public.studio_access')).rows[0].state,'revoked');
 await as(2,'no');await assert.rejects(()=>db.query('select * from public.studio_access'));
 }finally{await db.close();}
});
