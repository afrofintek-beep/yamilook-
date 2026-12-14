create schema if not exists private;

-- Pending invitations are separate from the guest list used by chat and LiveKit.
create table public.mokubico_sala_invites (
  conversa_id uuid not null references public.mokubico_conversas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  primary key (conversa_id, user_id)
);

create index mokubico_sala_invites_pending_by_user
  on public.mokubico_sala_invites (user_id, created_at) where status = 'pending';

alter table public.mokubico_sala_invites enable row level security;
revoke all on public.mokubico_sala_invites from public, anon, authenticated;
grant select on public.mokubico_sala_invites to authenticated;

create policy "Recipient and host can read sala invitations"
  on public.mokubico_sala_invites for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.mokubico_conversa_host(conversa_id) = (select auth.uid())
  );

create function private.mokubico_invite_to_sala(p_conversa uuid, p_user_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  room public.mokubico_conversas%rowtype;
  recipients uuid[];
  occupied integer;
  sent integer;
begin
  -- Inviting, accepting and ending the conversation all lock the same row.
  select * into room from public.mokubico_conversas
  where id = p_conversa and host_id = actor
  for update;
  if not found or room.space <> 'sala' or room.status <> 'live' then
    raise exception 'sala_unavailable' using errcode = '42501';
  end if;

  select array_agg(distinct candidate.id) into recipients
  from unnest(p_user_ids) candidate(id)
  join public.contacts c on c.user_id = actor and c.contact_user_id = candidate.id
  where candidate.id <> actor
    and not coalesce(c.is_blocked, false)
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id, b.blocked_id) in ((actor, candidate.id), (candidate.id, actor))
    )
    and not exists (
      select 1 from public.mokubico_conversa_guests g
      where g.conversa_id = room.id and g.user_id = candidate.id
    )
    and not exists (
      select 1 from public.mokubico_sala_invites i
      where i.conversa_id = room.id and i.user_id = candidate.id
    );

  if recipients is null then
    return 0;
  end if;

  select count(*) into occupied from (
    select user_id from public.mokubico_conversa_guests where conversa_id = room.id
    union
    select user_id from public.mokubico_sala_invites where conversa_id = room.id and status = 'pending'
  ) as seats where user_id <> actor;
  if occupied + cardinality(recipients) > 7 then
    raise exception 'sala_full' using errcode = 'P0001';
  end if;

  insert into public.mokubico_sala_invites (conversa_id, user_id, title)
    select room.id, recipient.id, room.title from unnest(recipients) recipient(id);
  get diagnostics sent = row_count;
  return sent;
end;
$$;

create function private.mokubico_respond_to_sala_invite(p_conversa uuid, p_accept boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  room public.mokubico_conversas%rowtype;
  invite_status text;
begin
  if p_accept is null then
    return false;
  end if;

  select c.* into room from public.mokubico_conversas c
  join public.mokubico_sala_invites i on i.conversa_id = c.id and i.user_id = actor
  where c.id = p_conversa and c.space = 'sala' and c.status = 'live'
  for update of c;
  if not found then
    return false;
  end if;

  select status into invite_status from public.mokubico_sala_invites
  where conversa_id = room.id and user_id = actor;

  -- Retrying the same response after a dropped connection is safe.
  if invite_status <> 'pending' then
    return invite_status = case when p_accept then 'accepted' else 'declined' end;
  end if;

  if p_accept and exists (
    select 1 from public.blocked_users b
    where (b.blocker_id, b.blocked_id) in ((actor, room.host_id), (room.host_id, actor))
  ) then
    update public.mokubico_sala_invites set status = 'expired', resolved_at = now()
    where conversa_id = room.id and user_id = actor;
    return false;
  end if;

  if p_accept then
    insert into public.mokubico_conversa_guests (conversa_id, user_id)
    values (room.id, actor)
    on conflict (conversa_id, user_id) do nothing;
  end if;

  update public.mokubico_sala_invites
  set status = case when p_accept then 'accepted' else 'declined' end, resolved_at = now()
  where conversa_id = room.id and user_id = actor;
  return true;
end;
$$;

create function public.mokubico_invite_to_sala(p_conversa uuid, p_user_ids uuid[])
returns integer language sql security invoker set search_path = ''
as $$ select private.mokubico_invite_to_sala(p_conversa, p_user_ids) $$;

create function public.mokubico_respond_to_sala_invite(p_conversa uuid, p_accept boolean)
returns boolean language sql security invoker set search_path = ''
as $$ select private.mokubico_respond_to_sala_invite(p_conversa, p_accept) $$;

revoke all on function
  private.mokubico_invite_to_sala(uuid, uuid[]),
  private.mokubico_respond_to_sala_invite(uuid, boolean),
  public.mokubico_invite_to_sala(uuid, uuid[]),
  public.mokubico_respond_to_sala_invite(uuid, boolean)
  from public, anon;
grant usage on schema private to authenticated;
grant execute on function
  private.mokubico_invite_to_sala(uuid, uuid[]),
  private.mokubico_respond_to_sala_invite(uuid, boolean),
  public.mokubico_invite_to_sala(uuid, uuid[]),
  public.mokubico_respond_to_sala_invite(uuid, boolean)
  to authenticated;

create function private.mokubico_expire_sala_invites()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.mokubico_sala_invites set status = 'expired', resolved_at = now()
  where conversa_id = new.id and status = 'pending';
  return new;
end;
$$;

revoke all on function private.mokubico_expire_sala_invites() from public, anon, authenticated;
create trigger mokubico_expire_sala_invites
  after update of status on public.mokubico_conversas
  for each row when (old.status = 'live' and new.status <> 'live' and new.space = 'sala')
  execute function private.mokubico_expire_sala_invites();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.mokubico_sala_invites;
  end if;
end;
$$;

notify pgrst, 'reload schema';
