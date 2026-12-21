create table private.yl_releases(
 id uuid primary key, author uuid, title text not null, body text not null, audience text not null,
 build text not null, created timestamptz default now(), expires timestamptz default now()+interval '14 days',
 mail boolean not null, push boolean not null
);
create table private.yl_preferences(
 uid uuid primary key references auth.users on delete cascade,
 mail boolean default false,push boolean default false,native_seen timestamptz
);
create table private.yl_deliveries(
 rid uuid references private.yl_releases on delete cascade, uid uuid references auth.users on delete cascade,
 seen timestamptz, opened timestamptz, clicked timestamptz, later timestamptz, adopted timestamptz,
 mail text, push text, primary key(rid,uid)
);
create index yl_inbox on private.yl_deliveries(uid,rid);
revoke all on private.yl_releases,private.yl_preferences,private.yl_deliveries from public,anon,authenticated;
create function private.yl_members(a text) returns table(member uuid, email_ok boolean, push_ok boolean)
language sql stable set search_path='' as $$
 select u.id,coalesce(p.mail,false) and u.email_confirmed_at is not null and u.email is not null,
 coalesce(p.push,false) and exists(select from public.native_call_devices d where d.user_id=u.id and d.expires_at>now())
 from auth.users u join public.profiles f on f.id=u.id left join private.yl_preferences p on p.uid=u.id
 where f.account_status='active' and u.deleted_at is null and coalesce(u.banned_until,now())<=now()
 and (a='all' or (a='unconfirmed' and p.native_seen is null and not exists(select from public.native_call_devices d where d.user_id=u.id))
 or exists(select from public.account_device_sessions s where s.user_id=u.id and s.app_surface='yamilook' and s.platform=a and s.last_seen>now()-interval '90 days'))
$$;
revoke all on function private.yl_members from public,anon,authenticated;
create function public.yl_admin(op text, payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare a text:=payload->>'audience'; r uuid:=(payload->>'id')::uuid; n int;
begin
 if not coalesce(public.has_role(auth.uid(),'admin') and public.admin_area_allowed('admin_campaigns'),false) then raise insufficient_privilege; end if;
 if op in ('preview','publish') then
 if a is null or a not in ('all','iOS','Android','unconfirmed') then raise exception 'Público inválido'; end if;
 if op='preview' then return (select jsonb_build_object('total',count(*),'mail',count(*) filter(where email_ok),'push',count(*) filter(where push_ok)) from private.yl_members(a)); end if;
 if length(trim(coalesce(payload->>'title',''))) not between 1 and 80 or length(trim(coalesce(payload->>'body',''))) not between 1 and 500 or coalesce(payload->>'build','') !~ '^[a-f0-9]{12}$' then raise exception 'Dados inválidos'; end if;
 perform pg_advisory_xact_lock(84472121);
 if exists(select from private.yl_releases where id=r) then return 'true'; end if;
 if exists(select from private.yl_releases where created>now()-interval '1 minute') then raise exception 'Aguarde um minuto'; end if;
 insert into private.yl_releases(id,author,title,body,audience,build,mail,push)
 values(r,auth.uid(),payload->>'title',payload->>'body',a,payload->>'build',coalesce((payload->>'mail')::boolean,false),coalesce((payload->>'push')::boolean,false));
 insert into private.yl_deliveries(rid,uid,mail,push) select r,member,
 case when email_ok and (payload->>'mail')::boolean then 'queued' end,
 case when push_ok and (payload->>'push')::boolean then 'queued' end from private.yl_members(a);
 get diagnostics n=row_count;
 if n=0 or n<>(payload->>'total')::int or payload->>'total' is null then raise exception 'Reveja o público'; end if;
 elsif op='stop' then update private.yl_releases set expires=now() where id=r and expires>now();
 elsif op<>'list' then raise exception 'Operação inválida'; end if;
 return (select coalesce(jsonb_agg(t order by t.created desc),'[]') from
 (select c.id,c.title,c.audience,c.created,c.build,c.expires>now() as active,count(d.uid) as total,count(seen) as seen,count(opened) as opened,count(clicked) as clicked,count(adopted) as adopted,
 count(*) filter(where d.mail='queued' or d.push='queued') as pending,
 count(*) filter(where d.mail='accepted') as emails,count(*) filter(where d.push='accepted') as pushes,
 count(*) filter(where d.mail='failed' or d.push='failed') as failed,
 count(*) filter(where d.mail='sending' or d.push='sending') as sending
 from private.yl_releases c left join private.yl_deliveries d on d.rid=c.id group by c.id order by c.created desc limit 50)t);
end $$;
create function public.yl_news(op text,payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); r uuid:=(payload->>'id')::uuid;
begin
 perform public.account_current_session_id();
 if me is null or not exists(select from public.profiles where id=me and account_status='active') then raise insufficient_privilege; end if;
 if op='prefs' then
 insert into private.yl_preferences(uid,mail,push) values(me,(payload->>'mail')::boolean,(payload->>'push')::boolean)
 on conflict(uid) do update set mail=excluded.mail,push=excluded.push;
 elsif op='check' then
 if (payload->>'native')::boolean then insert into private.yl_preferences(uid,native_seen) values(me,now()) on conflict(uid) do update set native_seen=now(); end if;
 update private.yl_deliveries d set adopted=now() from private.yl_releases c where c.id=d.rid and d.uid=me and c.expires>now() and c.build=payload->>'build' and adopted is null;
 elsif op in ('seen','open','click','later') then
 update private.yl_deliveries d set seen=coalesce(seen,now()),opened=case when op in ('open','click') then coalesce(opened,now()) else opened end,
 clicked=case when op='click' then coalesce(clicked,now()) else clicked end,later=case when op in ('later','click') then now() else later end
 from private.yl_releases c where d.uid=me and d.rid=r and c.id=r and c.expires>now();
 return 'true';
 end if;
 return jsonb_build_object('prefs',(select jsonb_build_object('mail',mail,'push',push) from private.yl_preferences where uid=me),
 'items',(select coalesce(jsonb_agg(t order by created desc),'[]') from (select c.id,c.title,c.body,c.created,d.later from private.yl_releases c join private.yl_deliveries d on c.id=d.rid where d.uid=me and c.expires>now() order by c.created desc limit 30)t));
end $$;
revoke all on function public.yl_news,public.yl_admin from public,anon;
grant execute on function public.yl_news,public.yl_admin to authenticated;
create function public.yl_dispatch(actor uuid,campaign uuid,recipient uuid default null,mail_result text default null,push_result text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d private.yl_deliveries; addr text; tok text;
begin
 if recipient is not null then
 update private.yl_deliveries set mail=case when mail='sending' then mail_result else mail end,push=case when push='sending' then push_result else push end where rid=campaign and uid=recipient;
 return 'true';
 end if;
 if not coalesce(public.has_role(actor,'admin') and integration_access_private.area_granted(actor,'admin_campaigns'),false) then raise insufficient_privilege; end if;
 select * into d from private.yl_deliveries where rid=campaign and (mail='queued' or push='queued') and exists(select from private.yl_releases where id=campaign and expires>now()) order by uid limit 1 for update skip locked;
 if not found then return null; end if;
 select case when p.mail and d.mail='queued' and u.email_confirmed_at is not null then u.email end,
 case when p.push and d.push='queued' then (select token from public.native_call_devices x join auth.sessions s on s.id=x.session_id and s.user_id=x.user_id where x.user_id=u.id and x.expires_at>now() and coalesce(s.not_after,now()+interval '1 minute')>now() order by x.expires_at desc limit 1) end
 into addr,tok from private.yl_preferences p join auth.users u on u.id=p.uid join public.profiles f on f.id=u.id where p.uid=d.uid and f.account_status='active' and u.deleted_at is null and coalesce(u.banned_until,now())<=now();
 update private.yl_deliveries set mail=case when addr is not null then 'sending' end,push=case when tok is not null then 'sending' end where rid=campaign and uid=d.uid;
 return jsonb_build_object('uid',d.uid,'email',addr,'token',tok);
end $$;
revoke all on function public.yl_dispatch from public,anon,authenticated;
grant execute on function public.yl_dispatch to service_role;