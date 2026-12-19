create table public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  processing_days smallint not null check (processing_days > 0),
  completed_at timestamptz check (completed_at >= requested_at)
);

alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from public, anon, authenticated, service_role;
grant select, insert on public.account_deletion_requests to service_role;

comment on table public.account_deletion_requests is
  'Staff-reviewed requests for permanent account deletion. A request does not delete any data.';
