import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const user = '00000000-0000-4000-8000-000000000001';
const migration = new URL('../../supabase/migrations/20261219093000_account_deletion_requests.sql', import.meta.url);

test('only the service role can record one request per account', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      insert into auth.users (id) values ('${user}');
    `);
    await db.exec(await readFile(migration, 'utf8'));
    await db.exec('set role authenticated');
    await assert.rejects(db.query('select * from public.account_deletion_requests'), /permission denied/);
    await assert.rejects(db.query(
      'insert into public.account_deletion_requests (user_id, processing_days) values ($1, 30)', [user],
    ), /permission denied/);
    await db.exec('set role service_role');
    const insert = `insert into public.account_deletion_requests (user_id, processing_days) values ($1, $2)
      on conflict (user_id) do nothing`;
    await db.query(insert, [user, 30]);
    await db.query(insert, [user, 14]);
    const { rows } = await db.query('select processing_days from public.account_deletion_requests where user_id = $1', [user]);
    assert.deepEqual(rows, [{ processing_days: 30 }]);
    await db.exec('reset role');
    const account = await db.query('select id from auth.users where id = $1', [user]);
    assert.equal(account.rows.length, 1);
  } finally {
    await db.close();
  }
});
