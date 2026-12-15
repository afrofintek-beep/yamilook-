-- Each issuer can list and revoke only their own trusted invitations.
DO $migration$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('private.trusted_invitations_service(text,uuid,jsonb)'::regprocedure) INTO definition;
 IF position('from (select * from private.trusted_invitations order by created_at desc limit 100) x' in definition)=0
 OR position('where id=(p_input->>''id'')::uuid for update' in definition)=0 THEN
 RAISE EXCEPTION 'Unexpected trusted invitation function definition';
 END IF;
 definition:=replace(definition,'from (select * from private.trusted_invitations order by created_at desc limit 100) x','from (select * from private.trusted_invitations where created_by=p_actor order by created_at desc limit 100) x');
 definition:=replace(definition,'where id=(p_input->>''id'')::uuid for update','where id=(p_input->>''id'')::uuid and created_by=p_actor for update');
 EXECUTE definition;
END $migration$;