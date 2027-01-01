create table public.business_event_pages (
 slug text primary key,
 business_id uuid not null references public.business_profiles(id) on delete cascade,
 title text not null,
 welcome text not null check (char_length(trim(welcome)) between 1 and 500)
);
alter table public.business_event_pages enable row level security;
revoke all on public.business_event_pages from public, anon, authenticated;
grant select(slug,title,welcome) on public.business_event_pages to anon, authenticated;
grant update(welcome) on public.business_event_pages to authenticated;
create policy read_active_event on public.business_event_pages for select to anon, authenticated
 using (exists (select 1 from public.business_profiles b where b.id=business_id and b.is_active));
create policy edit_own_welcome on public.business_event_pages for update to authenticated
 using (exists (select 1 from public.business_profiles b where b.id=business_id and b.is_active and b.user_id=(select auth.uid())))
 with check (exists (select 1 from public.business_profiles b where b.id=business_id and b.is_active and b.user_id=(select auth.uid())));
create index business_event_owner_idx on public.business_event_pages(business_id);
create function public.my_business_event_pages() returns setof text language sql stable security definer set search_path=''
as $$select e.slug from public.business_event_pages e join public.business_profiles b on e.business_id=b.id where b.is_active and b.user_id=auth.uid()$$;
revoke all on function public.my_business_event_pages() from public,anon;
grant execute on function public.my_business_event_pages() to authenticated;