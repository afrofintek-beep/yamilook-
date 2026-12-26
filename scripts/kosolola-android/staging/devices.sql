create table public.kosolola_preview_devices(
 token text primary key check(length(token) between 32 and 4096),
 user_id uuid not null references auth.users(id) on delete cascade,
 updated_at timestamptz not null default now());
alter table public.kosolola_preview_devices enable row level security;
revoke all on public.kosolola_preview_devices from public, anon, authenticated;
grant select,insert,update,delete on public.kosolola_preview_devices to service_role;
create index kosolola_preview_owner on public.kosolola_preview_devices(user_id);