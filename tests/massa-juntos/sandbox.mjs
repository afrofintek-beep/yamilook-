import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create schema payment_point_private;
create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid')::uuid $$;
create function payment_point_private.wallet_access_allowed(uuid) returns boolean language sql as $$ select true $$;
create table public.profiles(id uuid,username text);
create table public.contacts(user_id uuid,contact_user_id uuid,is_blocked boolean);
create table public.payment_point_orders(id uuid primary key, buyer_id uuid, status text, expires_at timestamptz);
create function public.payment_point_action(text,uuid default null,bigint default null,text default null) returns void language plpgsql as $$ begin if $1='create' then insert into public.payment_point_orders values($2,null,'pending',now()+interval '1 day'); end if; end $$;`);
await db.exec(readFileSync('supabase/migrations/20261216091500_massa_juntos.sql', 'utf8'));
const [a, b, c, g, k] = Array.from({ length: 5 }, () => crypto.randomUUID());
for (let u of [a, b, c]) await db.query('insert into profiles values($1,$2)', [u, u.slice(0, 5)]);
async function call(actor, action, data = {}) {
  await db.exec("set app.uid='" + actor + "'");
  return (
    await db.query('select public.massa_juntos_test($1,$2) res', [
      action,
      JSON.stringify({ actor, ...data }),
    ])
  ).rows[0].res;
}
const token = (await call(a, 'group', { id: g, title: 'Casa' })).groups[0].token;
assert.equal((await call(b, 'inspect', { token })).title, 'Casa');
assert.equal((await call(b, 'join', { token })).groups[0].token, null);
await call(a, 'close', { id: g });
await assert.rejects(call(c, 'join', { token }));
let bill = {
  id: k,
  title: 'Luz',
  category: 'Casa',
  phase: 'after',
  total: 3000,
  parts: [
    { id: a, amount: 1000 },
    { id: b, amount: 2000 },
  ],
};
await assert.rejects(call(a, 'bill', { ...bill, total: 3001 }));
await assert.rejects(
  call(a, 'bill', {
    ...bill,
    parts: [
      { id: a, amount: 1000 },
      { id: c, amount: 2000 },
    ],
  }),
);
assert.equal((await call(a, 'bill', bill)).bills[0].parts.length, 2);
await assert.rejects(call(a, 'bill', bill));
assert.equal((await call(b, 'list')).bills[0].parts.length, 1);
assert.equal((await call(c, 'list')).bills.length, 0);
await db.query("update payment_point_orders set buyer_id=$1,status='paid'", [b]);
assert.equal((await call(b, 'list')).bills[0].parts[0].status, 'paid');
assert.equal((await db.query('select * from payment_point_orders')).rows.length, 1);
await assert.rejects(call(c, 'list', { actor: a }));
console.log('OK');
await db.close();
