-- Daily counters contain no spoken text or audio. All quota updates are atomic.
create table massa_juntos.voice_usage (
  actor uuid primary key,
  day date not null,
  characters integer not null check (characters >= 0),
  requests integer not null check (requests >= 0)
);
alter table massa_juntos.voice_usage enable row level security;
revoke all on massa_juntos.voice_usage from public, anon, authenticated;

create function public.juntos_voice_allow(p_characters integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); d date := (now() at time zone 'Africa/Luanda')::date;
begin
  perform public.account_current_session_id();
  if u is null or payment_point_private.wallet_access_allowed(u) is not true then
    raise exception 'Carteira indisponível' using errcode = '42501';
  end if;
  if p_characters is null or p_characters not between 1 and 800 then
    raise exception 'Texto inválido';
  end if;
  -- One shared lock serialises global and per-user reservations across instances.
  perform pg_advisory_xact_lock(726184910);
  insert into massa_juntos.voice_usage values ('00000000-0000-0000-0000-000000000000',d,0,0)
    on conflict do nothing;
  insert into massa_juntos.voice_usage values (u,d,0,0) on conflict do nothing;
  update massa_juntos.voice_usage set day=d,characters=0,requests=0
    where actor in (u,'00000000-0000-0000-0000-000000000000') and day<>d;
  if exists(select 1 from massa_juntos.voice_usage where actor=u and (characters+p_characters>12000 or requests>=100))
    or exists(select 1 from massa_juntos.voice_usage where actor='00000000-0000-0000-0000-000000000000' and characters+p_characters>200000)
    then return false; end if;
  update massa_juntos.voice_usage set characters=characters+p_characters, requests=requests+1
    where actor in (u,'00000000-0000-0000-0000-000000000000');
  return true;
end;
$$;
revoke all on function public.juntos_voice_allow(integer) from public,anon;
grant execute on function public.juntos_voice_allow(integer) to authenticated;
