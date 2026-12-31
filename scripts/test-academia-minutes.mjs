import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('Academia authorizes the teaching session, each voter and the exact recording', async () => {
  const db = new PGlite();
  const [mentor, a, b, outsider, session, other, recording] = Array.from({length: 7}, () => randomUUID());
  const room = 'academia-' + session;
  const members = [a, b, mentor];
  const asUser = async (actor, action, people = members, name = room, id = recording) => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [actor]);
    const { rows } = await db.query('select public.academia_ai_check($1,$2,$3,$4) as ok', [name,id,people,action]);
    return rows[0].ok;
  };
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated;
      create table auth.users(id uuid primary key);
      create table academia_sessions(id uuid primary key, mentor_id uuid, status text,
        deleted_at timestamptz, price_coins integer, scheduled_at timestamptz);
      create table academia_reservations(session_id uuid,user_id uuid,status text);
      create table kumbu_ledger(user_id uuid,reference_id uuid,source text,action_type text,amount integer);
      grant select on academia_sessions,academia_reservations,kumbu_ledger to authenticated;
      insert into auth.users values ('${mentor}'),('${a}'),('${b}'),('${outsider}');
      insert into academia_sessions values ('${session}','${mentor}','scheduled',null,5,now()),
        ('${other}','${mentor}','live',null,0,now());
      insert into academia_reservations values ('${session}','${a}','reserved'),('${session}','${b}','reserved');
      insert into kumbu_ledger values ('${a}','${session}','academia','spend',-5);`);
    for (const file of ['20261023011037_academia_video_rooms', '20261231020000_mokubico_minutes', '20261231091853_academia_minutes']) {
      await db.exec(await readFile(new URL('../supabase/migrations/' + file + '.sql',import.meta.url),'utf8'));
    }
    await db.exec('set role anon');
    await assert.rejects(asUser(a,'allow'), /permission denied/);
    await db.exec('set role authenticated');
    await assert.rejects(db.exec('select * from mokubico_ai_votes'), /permission denied/);
    assert.equal(await asUser(a,'allow'),false, 'scheduled room');
    await db.exec(`reset role; update academia_sessions set status='live'; set role authenticated;`);
    assert.equal(await asUser(mentor,'ready',[],room,null),true);
    assert.equal(await asUser(a,'ready'),false);
    assert.equal(await asUser(mentor,'allow'),false);
    assert.equal(await asUser(outsider,'allow',[mentor,outsider]),false);
    assert.equal(await asUser(a,'allow',[a,a,mentor]),false);
    assert.equal(await asUser(a,'allow',[a,b]),false);
    assert.equal(await asUser(a,'allow',members,'mok-' + session),false);
    assert.equal(await asUser(a,'allow',members,'academia-bad'),false);
    assert.equal(await asUser(a,'allow'),true);
    assert.equal(await asUser(b,'allow'),false, 'missing debit');
    assert.equal(await asUser(mentor,'transcribe'),false, 'missing consent');
    assert.equal(await asUser(mentor,'transcribe',[a,mentor]),false, 'smaller group');
    await db.exec(`reset role; insert into kumbu_ledger values ('${b}','${session}','academia','spend',-5);
      set role authenticated;`);
    assert.equal(await asUser(b,'allow',[mentor,b,a]),true);
    assert.equal(await asUser(a,'minutes'),false);
    assert.equal(await asUser(mentor,'minutes',members,'academia-' + other),false);
    assert.equal(await asUser(mentor,'minutes',members,room,randomUUID()),false);
    assert.equal(await asUser(mentor,'transcribe'),true);
    await db.exec("reset role; update academia_sessions set status='ended'; set role authenticated;");
    assert.equal(await asUser(a,'allow'),false);
    assert.equal(await asUser(mentor,'ready'),false);
    assert.equal(await asUser(mentor,'minutes'),true, 'review after class');
    await db.exec("reset role; update mokubico_ai_usage set requests=100; set role authenticated;");
    assert.equal(await asUser(mentor,'minutes'),false, 'daily budget');
    await db.exec("reset role; update mokubico_ai_usage set requests=2; update mokubico_ai_votes set created_at=now()-interval '31 days'; set role authenticated;");
    assert.equal(await asUser(mentor,'transcribe'),false, 'expired');
    await db.exec("reset role; update mokubico_ai_votes set created_at=now(); set role authenticated;");
    assert.equal(await asUser(b,'withdraw'),true);
    assert.equal(await asUser(mentor,'minutes'),false);
    await db.exec("reset role; update academia_sessions set status='live'; set role authenticated;");
    assert.equal(await asUser(b,'allow'),false, 'cannot reinstate a withdrawn vote');
  } finally {
    await db.close();
  }
});
