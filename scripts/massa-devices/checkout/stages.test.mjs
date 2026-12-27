// Start at repo root on Node 22+ with @electric-sql/pglite@0.3.14 installed.
// In-memory database only. The original TAP fixture substitutes authentication.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite(),exec=s=>db.exec(s);
const value=async s=>(await db.query('select ('+'select '+s+') as result')).rows[0].result;
const uid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const login=i=>exec("set app.actor='"+uid(i)+"'");
await exec(`create role anon;create role service_role;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key);
 create table profiles(id uuid primary key,display_name text,country_code text default 'AO');
 create function auth.uid() returns uuid language sql as $$select current_setting('app.actor')::uuid$$;
 create function has_role(uuid,text) returns boolean language sql as $$select false$$;
 create table wallet_pilot_access(user_id uuid primary key);
 create function has_wallet_access() returns boolean language sql as $$select exists(select from public.wallet_pilot_access where user_id=auth.uid())$$;`);
const migration=name=>exec(readFileSync('supabase/migrations/'+name+'.sql','utf8'));
await migration('20261118163926_payment_point_sandbox');
await exec(`alter table payment_point_orders add column payment_provider text;
 create function payment_point_private.wallet_access_allowed(uuid) returns boolean language sql as $$select exists(select from public.wallet_pilot_access where user_id=$1)$$;`);
await migration('20261227050000_massa_nfc_pilot');
await migration('20261227062000_massa_tap');
await migration('20261227062100_massa_tap_nearby_guard');
await exec(readFileSync(new URL('reconcile.sql',import.meta.url),'utf8'));
for(let i=1;i<=41;i++){
 await login(i);
 await exec("insert into auth.users values(auth.uid()); insert into profiles(id,display_name) values(auth.uid(),'Teste'); insert into payment_point_wallets(user_id,merchant,purchased) values(auth.uid(),"+(i<=20)+","+(i<=20?0:1000000)+")");
 if(i<=40)await exec('insert into wallet_pilot_access values(auth.uid())');
 if(i===1)await exec('insert into payment_point_private.nfc_merchants values(1,auth.uid(),true)');
}
const group=(start,n)=>"array["+Array.from({length:n},(_,i)=>"'"+uid(i+start)+"'").join(',')+"]::uuid[]";
const increase=n=>value("payment_point_private.expand_tap("+n+","+ (n===5?group(2,4):group(6,15))+")");
await assert.rejects(increase(5),/Concluir/);
await assert.rejects(increase(20),/sequência/);
for(let i=1;i<=20;i++){
 await login(i);
 const ref=await value("massa_tap('issue',250000)");
 const inspect=()=>value("massa_tap_receipt('"+ref+"')");
 const run=op=>value("payment_point_action('"+op+"','"+ref+"')");
 assert.equal((await inspect()).balanced,false);
 await login(20+i);
 await run('pay');await run('pay');
 assert.equal((await inspect()).balanced,true);assert.equal((await inspect()).status,'paid');
 await login(41);await assert.rejects(inspect(),/reservado/);
 await login(i===1?2:1);await assert.rejects(inspect(),/indisponível/);
 await login(i);if(i===1)await assert.rejects(increase(5),/Concluir/);
 await run('refund');await run('refund');
 assert.equal((await inspect()).balanced,true);assert.equal((await inspect()).status,'refunded');
 if(i===1)assert.equal(await increase(5),5);
 if(i===4)await assert.rejects(increase(20),/Concluir/);
 if(i===5)assert.equal(await increase(20),20);
}
assert.equal(await value("count(*)::int from payment_point_private.nfc_cards"),100);
assert.equal(await value("count(*)::int from payment_point_orders where status='refunded'"),20);
assert.equal(await value("count(*)::int from payment_point_entries"),80);
assert.equal(await value("count(*)::int from payment_point_wallets where (merchant and earned<>0) or (not merchant and purchased<>1000000)"),0);
await db.close();
console.log('PASS rollout 1/5/20, 100 slots, 20 refunds, aggregate reconciliation. Simulated authentication.');
