-- Only a public HTTPS site name is returned. No session material is passed to a browser.
create function public.massa_tap_site() returns text language sql stable security definer
set search_path='' as $$select 'https://'||rp from wallet_security.tap_site where single$$;
revoke all on function public.massa_tap_site() from public;
grant execute on function public.massa_tap_site() to anon,authenticated;
