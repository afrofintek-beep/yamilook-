create function private.mentor_dialogue(p_user uuid,p_action text,p_message text)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid();
begin
 if u is null or p_action is null or not (
   (p_action='reply' and u=p_user) or
   (p_action in ('review','clarify','interview','reserve','message') and coalesce(public.has_role(u,'admin'),false))
 ) then raise exception 'Sem autorização' using errcode='42501'; end if;
 if coalesce(length(trim(p_message)),0) not between 1 and 1500 then raise exception 'Mensagem inválida'; end if;
 perform 1 from public.mentor_profiles where user_id=p_user and status in ('pending','review_required') for update;
 if not found then raise exception 'Candidatura encerrada'; end if;
 insert into public.academia_mentor_audit(mentor_id,actor_id,action,reason)
 values(p_user,u,p_action,trim(p_message));
end $$;
create function public.mentor_dialogue(p_user uuid,p_action text,p_message text)
returns void language sql security invoker set search_path='' as $$
 select private.mentor_dialogue(p_user,p_action,p_message)
$$;
revoke all on function private.mentor_dialogue(uuid,text,text),public.mentor_dialogue(uuid,text,text) from public,anon;
grant execute on function private.mentor_dialogue(uuid,text,text),public.mentor_dialogue(uuid,text,text) to authenticated;
