create function private.mokubico_resend_sala(p_conversa uuid, p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  perform 1 from public.mokubico_conversas
    where id=p_conversa and host_id=actor and space='sala' and status='live' for update;
  if not found then return false; end if;
  update public.mokubico_sala_invites i set created_at=now()
    where i.conversa_id=p_conversa and i.user_id=p_user and i.status='pending'
    and i.created_at <= now() - interval '1 minute'
    and exists(select 1 from public.contacts c where c.user_id=actor and c.contact_user_id=p_user and not coalesce(c.is_blocked,false))
    and not exists(select 1 from public.blocked_users b where (b.blocker_id,b.blocked_id) in ((actor,p_user),(p_user,actor)))
    and not exists(select 1 from public.mokubico_conversa_guests g where g.conversa_id=p_conversa and g.user_id=p_user);
  return found;
end;
$$;
create function public.mokubico_resend_sala(p_conversa uuid, p_user uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select private.mokubico_resend_sala(p_conversa,p_user) $$;
revoke all on function private.mokubico_resend_sala(uuid,uuid), public.mokubico_resend_sala(uuid,uuid) from public, anon;
grant execute on function private.mokubico_resend_sala(uuid,uuid), public.mokubico_resend_sala(uuid,uuid) to authenticated;
