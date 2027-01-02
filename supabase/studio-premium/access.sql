-- Migration candidate: apply only in an isolated test project before rollout.
create table public.studio_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending','approved','denied','suspended','revoked')),
  plan text check (plan in ('trial','courtesy')),
  expires_at timestamptz,
  reason text not null default '' check (length(reason)<=500),
  changed_at timestamptz not null default now(),
  check ((state='approved' and plan is not null and expires_at is not null)
      or (state<>'approved' and plan is null and expires_at is null))
);
create table public.studio_access_audit (
  id bigint generated always as identity primary key,
  actor uuid not null, subject uuid not null, state text not null,
  plan text, expires_at timestamptz, reason text not null, created_at timestamptz not null default now()
);
alter table public.studio_access enable row level security;
alter table public.studio_access_audit enable row level security;
revoke all on public.studio_access,public.studio_access_audit from public,anon,authenticated;
grant select on public.studio_access,public.studio_access_audit to authenticated;
grant insert(user_id,state,plan,expires_at,reason),update(state,plan,expires_at,reason) on public.studio_access to authenticated;
create policy studio_read on public.studio_access for select to authenticated using (
  (select public.account_current_session_id()) is not null and
  (user_id=(select auth.uid()) or (select public.has_role(auth.uid(),'admin')))
);
create policy studio_request on public.studio_access for insert to authenticated with check (
  (select public.account_current_session_id()) is not null and (
    (user_id=(select auth.uid()) and state='pending' and plan is null and expires_at is null and reason='')
    or (select public.has_role(auth.uid(),'admin'))
  )
);
create policy studio_decide on public.studio_access for update to authenticated using (
  (select public.account_current_session_id()) is not null and (select public.has_role(auth.uid(),'admin'))
) with check (
  (select public.account_current_session_id()) is not null and (select public.has_role(auth.uid(),'admin'))
);
create policy studio_audit_read on public.studio_access_audit for select to authenticated using (
  (select public.account_current_session_id()) is not null and (select public.has_role(auth.uid(),'admin'))
);
create schema if not exists studio_internal;
revoke all on schema studio_internal from public,anon,authenticated;
create function studio_internal.validate_studio_access() returns trigger
language plpgsql security invoker set search_path='' as $studio$
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  if new.state='approved' and (new.expires_at<=now() or new.expires_at>now()+interval '366 days' or length(trim(new.reason))=0) then
    raise exception 'invalid_approval';
  end if;
  new.changed_at:=now();
  return new;
end $studio$;
revoke all on function studio_internal.validate_studio_access() from public,anon,authenticated;
create trigger studio_access_validate before insert or update on public.studio_access
  for each row execute function studio_internal.validate_studio_access();
create function studio_internal.audit_studio_access() returns trigger
language plpgsql security definer set search_path='' as $studio$
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  insert into public.studio_access_audit(actor,subject,state,plan,expires_at,reason)
    values(auth.uid(),new.user_id,new.state,new.plan,new.expires_at,new.reason);
  return null;
end $studio$;
revoke all on function studio_internal.audit_studio_access() from public,anon,authenticated;
create trigger studio_access_audit after insert or update on public.studio_access
  for each row execute function studio_internal.audit_studio_access();
