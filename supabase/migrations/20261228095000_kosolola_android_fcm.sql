-- Preserve APNs tokens. A namespaced Android token is valid only for KOSOLOLA.
-- Reuse the existing session FK, duplicate protection, RLS and locked claims.
alter table public.native_call_devices
  drop constraint native_call_devices_token_check,
  add constraint native_call_devices_token_check check (
    token ~ '^[0-9a-f]{64,200}$' or (
      app_bundle_id = 'com.kosolola.app' and voip_token is null
      and length(token) between 36 and 2052 and token ~ '^fcm:[A-Za-z0-9_:.%-]+$'
    )
  );
