-- Only a named, active campaign with five places per eligible issuer.
create or replace function public.benvindo_2027_five()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  campaign uuid;
  n int;
  result jsonb;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  select id into strict campaign from public.invitation_campaigns
   where name='Benvindo 2027' and status='active' and max_per_user=5
     and max_total between 5 and 1250 and starts_at <= clock_timestamp()
     and ends_at > clock_timestamp() and ends_at <= timestamptz '2027-01-03 00:00+01'
   for update;
  if private.invitation_campaign_eligible(campaign,actor) is not true then
    raise exception 'Not eligible';
  end if;
  select count(*) into n from public.user_invitations where campaign_id=campaign and invited_by=actor;
  for k in (n+1)..5 loop
    perform private.issue_campaign_invitation(campaign,gen_random_uuid(),null::text);
  end loop;
  select jsonb_agg(jsonb_build_object(
    'code',case when used_at is null and expires_at>clock_timestamp() then code end,
    'state',case when used_at is not null then 'used' when expires_at<=clock_timestamp() then 'expired' else 'pending' end,
    'expires_at',expires_at) order by created_at,request_id)
    into result from public.user_invitations where campaign_id=campaign and invited_by=actor;
  if jsonb_array_length(result) is distinct from 5 then raise exception 'Incomplete batch'; end if;
  return result;
end $$;
revoke all on function public.benvindo_2027_five() from public,anon;
grant execute on function public.benvindo_2027_five() to authenticated;