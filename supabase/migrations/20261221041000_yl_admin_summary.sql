-- Pilot recipients must be active and selected by immutable profile ID.
create function private.yl_selected(a text,ids jsonb) returns table(member uuid,email_ok boolean,push_ok boolean)
language plpgsql stable set search_path='' as $$
declare chosen uuid[];
begin
 if a <> 'pilot' then return query select * from private.yl_members(a); return; end if;
 if coalesce(jsonb_array_length(ids),0) not between 1 and 25 then raise exception 'Seleccione entre 1 e 25 contas'; end if;
 chosen:=array(select distinct v::uuid from jsonb_array_elements_text(ids) v);
 if cardinality(chosen)<>(select count(*) from private.yl_members('all') m where m.member=any(chosen)) then raise exception 'Conta indisponível'; end if;
 return query select * from private.yl_members('all') m where m.member=any(chosen);
end $$;
revoke all on function private.yl_selected from public,anon,authenticated;
create or replace function public.yl_admin(op text, payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare a text:=payload->>'audience'; r uuid:=(payload->>'id')::uuid; n int;
begin
 if not coalesce(public.has_role(auth.uid(),'admin') and public.admin_area_allowed('admin_campaigns'),false) then raise insufficient_privilege; end if;
 if op='lookup' then
 if length(trim(payload->>'name')) between 2 and 60 then
 return (select coalesce(jsonb_agg(t),'[]') from (select id,username,display_name from public.profiles where account_status='active' and strpos(lower(username),lower(trim(payload->>'name')))=1 order by username limit 8)t);
 end if;
 return '[]';
 end if;
 if op in ('preview','publish') then
 if a is null or a not in ('all','iOS','Android','unconfirmed','pilot') then raise exception 'Público inválido'; end if;
 if op='preview' then return (select jsonb_build_object('total',count(*),'mail',count(*) filter(where email_ok),'push',count(*) filter(where push_ok)) from private.yl_selected(a,payload->'ids')); end if;
 if length(trim(coalesce(payload->>'title',''))) not between 1 and 80 or length(trim(coalesce(payload->>'body',''))) not between 1 and 500 or coalesce(payload->>'build','') !~ '^[a-f0-9]{12}$' then raise exception 'Dados inválidos'; end if;
 perform pg_advisory_xact_lock(84472121);
 if exists(select from private.yl_releases where id=r) then return 'true'; end if;
 if exists(select from private.yl_releases where created>now()-interval '1 minute') then raise exception 'Aguarde um minuto'; end if;
 insert into private.yl_releases(id,author,title,body,audience,build,mail,push)
 values(r,auth.uid(),payload->>'title',payload->>'body',a,payload->>'build',coalesce((payload->>'mail')::boolean,false),coalesce((payload->>'push')::boolean,false));
 insert into private.yl_deliveries(rid,uid,mail,push) select r,member,
 case when email_ok and (payload->>'mail')::boolean then 'queued' end,
 case when push_ok and (payload->>'push')::boolean then 'queued' end from private.yl_selected(a,payload->'ids');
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

create table private.yl_operations (
 id bigint generated always as identity primary key, actor uuid, event text not null, subject uuid, at_time timestamptz default now()
);
revoke all on private.yl_operations from public,anon,authenticated;
create function private.yl_log_operation() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='user_roles' then
 if tg_op in ('DELETE','UPDATE') then
 insert into private.yl_operations(actor,event,subject) values(auth.uid(),'Retirou '||old.role::text,old.user_id); end if;
 if tg_op in ('INSERT','UPDATE') then
 insert into private.yl_operations(actor,event,subject) values(auth.uid(),'Atribuiu '||new.role::text,new.user_id); end if;
 else
 insert into private.yl_operations(actor,event,subject) values(auth.uid(),case when tg_op='INSERT' then 'Publicou aviso' else 'Encerrou aviso' end,new.id);
 end if;
 return null;
end $$;
revoke all on function private.yl_log_operation from public,anon,authenticated;
create trigger yl_audit_roles after insert or update or delete on public.user_roles for each row execute function private.yl_log_operation();
create trigger yl_audit_news after insert or update of expires on private.yl_releases for each row execute function private.yl_log_operation();
create function public.yl_summary(days integer default 7) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare since timestamptz; today date:=(now() at time zone 'Africa/Luanda')::date;
begin
 perform public.account_current_session_id();
 if not coalesce(public.has_role(auth.uid(),'admin'),false) or days is null or days not in (1,7,30) then raise insufficient_privilege; end if;
 since:=(today-days+1)::timestamp at time zone 'Africa/Luanda';
 return jsonb_build_object(
 'accounts',(select count(*) from public.profiles where account_status='active'),
 'newUsers',(select count(*) from public.profiles where created_at>=since),
 'users',(select count(distinct user_id) from public.account_device_sessions where app_surface='yamilook' and last_seen>=since),
 'ios',(select count(distinct user_id) from public.account_device_sessions where app_surface='yamilook' and platform='iOS' and last_seen>=since),
 'android',(select count(distinct user_id) from public.account_device_sessions where app_surface='yamilook' and platform='Android' and last_seen>=since),
 'returning',(select count(distinct p.id) from public.profiles p join public.account_device_sessions s on s.user_id=p.id where p.created_at>=since-days*interval '1 day' and p.created_at<since and s.last_seen>=since and s.app_surface='yamilook'),
 'cohort',(select count(*) from public.profiles where created_at>=since-days*interval '1 day' and created_at<since),
 'posts',(select count(*) from public.posts where created_at>=since),
 'likes',(select count(*) from public.post_likes where created_at>=since),
 'messages',(select count(*) from public.messages where created_at>=since),
 'calls',(select count(*) from public.calls where created_at>=since),
 'failed',(select count(*) from public.calls where created_at>=since and status::text='failed'),
 'reports',(select count(*) from public.content_reports where resolved_at is null),
 'rooms',(select count(*) from public.mokubico_conversas where created_at>=since),
 'live',(select count(distinct user_id) from public.live_participants where joined_at>=since),
 'companies',(select count(*) from public.business_profiles where is_active),
 'finance',case when public.admin_area_allowed('admin_payouts') then (select count(*) from public.payout_requests where created_at>=since) end,
 'processed',case when public.admin_area_allowed('admin_payouts') then (select coalesce(sum(amount_kumbu),0) from public.payout_requests where created_at>=since and status::text='processed') end,
 'news',case when public.admin_area_allowed('admin_campaigns') then (select count(*) from private.yl_releases where expires>now()) end,
 'series',(select jsonb_agg(jsonb_build_object('day',today-i,'registrations',coalesce(a.n,0),'posts',coalesce(b.n,0)) order by i desc)
 from generate_series(0,days-1) i
 left join (select (created_at at time zone 'Africa/Luanda')::date dt,count(*) n from public.profiles where created_at>=since group by 1)a on a.dt=today-i
 left join (select (created_at at time zone 'Africa/Luanda')::date dt,count(*) n from public.posts where created_at>=since group by 1)b on b.dt=today-i),
 'audit',(select coalesce(jsonb_agg(t),'[]') from (select o.at_time,o.event,coalesce(p.username,'Sistema') as actor,coalesce(u.username,left(o.subject::text,8)) as subject from private.yl_operations o left join public.profiles p on p.id=o.actor left join public.profiles u on u.id=o.subject where o.at_time>=since order by o.id desc limit 30)t));
end $$;
revoke all on function public.yl_summary from public,anon;
grant execute on function public.yl_summary to authenticated;