-- Only the profile owner's address book can establish a presence audience.
CREATE FUNCTION private.can_read_social_presence(subject uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT viewer.id IS NOT NULL AND (
   viewer.id = subject OR (
     EXISTS (SELECT 1 FROM public.contacts c WHERE c.user_id = subject
       AND c.contact_user_id = viewer.id AND c.is_blocked IS NOT TRUE)
     AND NOT EXISTS (SELECT 1 FROM public.blocked_users b
       WHERE (b.blocker_id,b.blocked_id) IN ((subject,viewer.id),(viewer.id,subject)))
     AND NOT EXISTS (SELECT 1 FROM public.contacts c WHERE c.user_id = viewer.id
       AND c.contact_user_id = subject AND c.is_blocked IS TRUE)
   )
 ) FROM (SELECT auth.uid() AS id) viewer;
$$;
REVOKE ALL ON FUNCTION private.can_read_social_presence(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_social_presence(uuid) TO authenticated;

ALTER POLICY "Read safe presence" ON public.profile_presence
 USING (private.can_read_social_presence(id));

CREATE OR REPLACE VIEW public.public_profiles WITH (security_barrier=true) AS
SELECT p.id,p.display_name,p.username,p.avatar_url,p.bio,p.level,
 (private.can_read_social_presence(p.id) AND p.show_online_status IS TRUE AND coalesce(p.is_online,false)
  AND p.last_seen > now()-interval '2 minutes') AS is_online,
 CASE WHEN private.can_read_social_presence(p.id) AND p.show_last_seen IS TRUE THEN p.last_seen ELSE NULL END AS last_seen,
 p.status_message,p.created_at,p.updated_at,p.is_verified,p.is_creator,p.founder_number,
 p.profile_theme_color,p.show_online_status,p.show_last_seen,p.show_read_receipts,
 p.show_typing_indicators,p.photos_visibility
FROM public.profiles p;
-- This deliberately privileged view exposes only this fixed whitelist, never p.*.
REVOKE ALL ON public.public_profiles FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.public_profiles TO authenticated;
CREATE OR REPLACE FUNCTION private.publish_safe_profile_presence()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.profile_presence(id,is_online,last_seen,show_online_status,show_last_seen,show_read_receipts,show_typing_indicators)
 VALUES (NEW.id,coalesce(NEW.is_online,false) AND coalesce(NEW.show_online_status,false),
 CASE WHEN NEW.show_last_seen IS TRUE THEN NEW.last_seen ELSE NULL END,
 coalesce(NEW.show_online_status,false),coalesce(NEW.show_last_seen,false),
 coalesce(NEW.show_read_receipts,true),coalesce(NEW.show_typing_indicators,true))
 ON CONFLICT(id) DO UPDATE SET is_online=excluded.is_online,last_seen=excluded.last_seen,
 show_online_status=excluded.show_online_status,show_last_seen=excluded.show_last_seen,
 show_read_receipts=excluded.show_read_receipts,show_typing_indicators=excluded.show_typing_indicators;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.publish_safe_profile_presence() FROM PUBLIC,anon,authenticated;

UPDATE public.profile_presence s
SET is_online = s.is_online AND p.show_online_status IS TRUE,
    last_seen = CASE WHEN p.show_last_seen IS TRUE THEN s.last_seen END,
    show_online_status = p.show_online_status IS TRUE,
    show_last_seen = p.show_last_seen IS TRUE
FROM public.profiles p WHERE p.id = s.id
 AND (p.show_online_status IS NULL OR p.show_last_seen IS NULL);

-- Trigger functions execute through their installed triggers.
DO $$
DECLARE f regprocedure;
BEGIN
 FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
 WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
 AND p.prorettype = 'trigger'::regtype
 LOOP
   EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
 END LOOP;
END $$;

ALTER FUNCTION public.afroloc_nom(text,text,text,text,double precision,double precision) SET search_path = '';
ALTER FUNCTION public.afroloc_b36zz(bigint) SET search_path = '';
ALTER FUNCTION public.afroloc_b36_signed(bigint) SET search_path = '';
ALTER FUNCTION public.set_referral_code() SET search_path = '';
ALTER FUNCTION public.podp_haversine_m(double precision,double precision,double precision,double precision) SET search_path = '';
NOTIFY pgrst, 'reload schema';
