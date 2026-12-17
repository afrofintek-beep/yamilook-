import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec(`create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql as 'select nullif(current_setting(''test.uid'',true),'''')::uuid';
`+readFileSync(process.argv[2]||'supabase/migrations/20261217040000_event_trial.sql','utf8'))
const call=async(op,key=null,v='',room='YAMILOOK')=>(await db.query('select event_trial($1,$2,$3,$4,2) as result',[op,key,v,room])).rows[0].result
await db.exec('set role anon')
await assert.rejects(call('create',null,'Bad'))
await db.exec(`reset role;insert into event_demo.hosts values('00000000-0000-4000-8000-000000000001');set role authenticated;set test.uid='00000000-0000-4000-8000-000000000001'`)
const id=await call('create',null,'Teste'), other=await call('create',null,'Outro')
await db.exec("set test.uid='';set role anon")
const a=await call('join',id,'Ana'), b=await call('join',id,'Beto'), c=await call('join',other,'C')
assert.notEqual(a,b)
await assert.rejects(call('join',id,'D'),/full/)
await assert.rejects(call('close',id))
await assert.rejects(call('read',id))
await assert.rejects(call('post',a,'X','MASSA'))
await call('post',a,'Olá')
assert.equal((await call('read',b)).items[0].body,'Olá')
assert.equal((await call('read',c)).items.length,0)
await db.exec("reset role;update event_demo.events set admission=now();set role anon")
await assert.rejects(call('join',other,'D'),/expired/)
await call('read',b)
await db.exec("reset role;update event_demo.events set expiry=now();set role anon")
await assert.rejects(call('read',b))
await db.exec("set role authenticated;set test.uid='00000000-0000-4000-8000-000000000001'")
assert.equal((await call('close',id)).count,2)
assert.equal((await call('close',other)).count,1)
console.log('OK')
