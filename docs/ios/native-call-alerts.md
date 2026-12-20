# Native iPhone call alerts

This change adds standard APNs call alerts to the Capacitor iOS application. The existing web push implementation cannot deliver notifications to its WKWebView. The user explicitly enables alerts in Settings. Tapping an unexpired alert checks the authenticated ringing-call query; it never answers a call or authorizes joining from a payload.

## Release gates

1. Apply `20261220213016_native_call_push.sql` and deploy `native-call-push`, including its `apns.ts` and `../call-push/validation.ts` dependencies. JWT verification is performed with Supabase `getUser` inside the function. Device registrations and delivery claims are service-role only.
2. Enable Push Notifications for Apple App ID `com.yamilook.app`. Renew the distribution provisioning profile to include the production `aps-environment` entitlement. The unsigned CI build does not validate provisioning.
3. Store `APNS_PRIVATE_KEY`, `APNS_KEY_ID`, and `APNS_TEAM_ID` in Supabase Edge Function secrets. Use a key authorized for this application's production APNs topic. Never put private keys in the repository, web environment, browser or logs. App Store Connect API keys are not a substitute for APNs authorization.
4. Build and upload a new signed TestFlight binary containing `@capacitor/push-notifications`. An OTA web update cannot install this native plugin. Publish the matching web bundle loaded by `capacitor.config.ts` only with the backend available.
5. On two physical iPhones, install the new build and sign in. In Settings enable call alerts and allow iOS notifications. Test in foreground, background and locked-screen states, Wi-Fi and mobile data. Verify rejected permissions, Focus mode, caller cancellation, expired alerts, blocked contacts, logout/account switching and offline logout. Verify tapping opens the incoming-call UI without automatically answering. Record the installed build numbers and APNs delivery response.

## Scope and limitations

These are ordinary notification banners with the default notification sound, not a continuous incoming-phone-call screen. Focus/notification settings can suppress them. Native PushKit/CallKit, native media lifecycle and answering while the web view is suspended remain separate implementation work. General message, reaction and payment APNs notifications are not implemented here. Do not advertise all notifications or background calling as fixed.

The endpoint is fixed to production APNs for TestFlight. Development-signed device builds using sandbox tokens are not supported by this endpoint. Device-token ownership conflicts fail closed and may require signing out the previous session before re-enabling. Session expiry/revocation prevents further delivery. Device registrations expire after 30 days and refresh while the app is used. Delivery claims deduplicate each call/device and limit five attempts per minute per device; failed attempts are not retried in this version.

## Verification

- `npx vitest run src/features/native-push/client.test.ts src/lib/call-push.test.ts`
- `node --test tests/native-push/database.test.mjs`
- `npx tsc --noEmit -p tsconfig.app.json`
- `deno check --no-config --no-lock --node-modules-dir=none supabase/functions/native-call-push/index.ts`
- Existing iOS distribution PR workflow: web build, Capacitor sync, unsigned Xcode build.

Automated tests do not prove APNs delivery, provisioning validity or physical-device call behavior. Do not release until those gates are verified.
