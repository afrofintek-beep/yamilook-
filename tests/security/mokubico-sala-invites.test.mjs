import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [host, guest, recipient, outsider, blocked, nonContact, ...contacts] = Array.from({ length: 14 }, (_, i) => uuid(i + 1));
const sala = uuid(100);
const quarto = uuid(101);
const migration = (name) => readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');

test('live Sala invitations preserve consent, privacy, the participant limit and the existing room', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    create table public.profiles (id uuid primary key);
    create table public.contacts (user_id uuid, contact_user_id uuid, is_blocked boolean);
    create table public.blocked_users (blocker_id uuid, blocked_id uuid);
    create publication supabase_realtime;
  `);
  for (const name of [
    '20260709230000_mokubico_conversas',
    '20260709240000_mokubico_conversas_rls_fix',
    '20260709280000_mokubico_pro_media',
    '20261214163544_mokubico_sala_invites',
  ]) {
    await db.exec(await migration(name));
  }
  await db.exec('grant select, insert, update on public.mokubico_conversas, public.mokubico_conversa_guests to authenticated');
  await db.query('insert into auth.users select unnest($1::uuid[])', [[host, guest, recipient, outsider, blocked, nonContact, ...contacts]]);
  await db.query("insert into public.mokubico_conversas (id, host_id, space, title, livekit_room_name) values ($1,$3,'sala','Estudo','mok-sala'), ($2,$4,'quarto','Privado','mok-quarto')", [sala, quarto, host, outsider]);
  await db.query('insert into public.mokubico_conversa_guests (conversa_id,user_id) values ($1,$2)', [sala, guest]);
  await db.query('insert into public.contacts select $1, unnest($2::uuid[]), false', [host, [guest, recipient, blocked, ...contacts]]);
  await db.query('insert into public.blocked_users values ($1,$2)', [blocked, host]);

  const as = async (id) => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id ?? '']);
    await db.exec(id ? 'set role authenticated' : 'set role anon');
  };
  const result = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.result;
  const invite = (ids, room = sala) => result('select public.mokubico_invite_to_sala($1,$2) as result', [room, ids]);
  const answer = (accept) => result('select public.mokubico_respond_to_sala_invite($1,$2) as result', [sala, accept]);
  const tokenCheck = () => result("select public.can_join_mokubico_room('mok-sala') as result");
  const status = (id) => result('select status as result from public.mokubico_sala_invites where conversa_id = $1 and user_id = $2', [sala, id]);

  await as(null);
  await assert.rejects(invite([recipient]), /permission denied/);

  await as(outsider);
  await assert.rejects(invite([recipient]), /sala_unavailable/);
  await assert.rejects(invite([recipient], quarto), /sala_unavailable/);
  assert.equal(await answer(true), false);

  await as(host);
  assert.equal(await invite([host, guest, recipient, recipient, blocked, nonContact]), 1);
  assert.equal(await invite([recipient]), 0);

  await as(outsider);
  assert.equal(await status(recipient), undefined);
  assert.equal(await answer(true), false);
  await assert.rejects(db.query('update public.mokubico_sala_invites set status = $1', ['accepted']), /permission denied/);

  await as(recipient);
  assert.equal(await status(recipient), 'pending');
  assert.equal((await tokenCheck()).allowed, false);
  assert.equal(await result('select count(*)::int as result from public.mokubico_conversas where id = $1', [sala]), 0);
  assert.equal(await answer(true), true);
  assert.equal(await answer(true), true);
  assert.equal(await answer(false), false);
  assert.equal(await status(recipient), 'accepted');
  assert.equal((await tokenCheck()).conversa_id, sala);
  assert.equal((await tokenCheck()).allowed, true);
  assert.equal(await result('select livekit_room_name as result from public.mokubico_conversas where id = $1', [sala]), 'mok-sala');

  await as(host);
  await assert.rejects(invite(contacts.slice(0, 6)), /sala_full/);
  assert.equal(await status(contacts[0]), undefined);
  assert.equal(await invite(contacts.slice(0, 5)), 5);
  await assert.rejects(invite([contacts[5]]), /sala_full/);

  await as(contacts[0]);
  assert.equal(await answer(false), true);
  assert.equal(await answer(true), false);
  assert.equal((await tokenCheck()).allowed, false);

  await as(host);
  assert.equal(await invite([contacts[5]]), 1);
  await db.query("update public.mokubico_conversas set status = 'ended' where id = $1", [sala]);
  await assert.rejects(invite([contacts[6]]), /sala_unavailable/);

  await as(contacts[5]);
  assert.equal(await status(contacts[5]), 'expired');
  assert.equal(await answer(true), false);
  assert.equal((await tokenCheck()).allowed, false);
});
