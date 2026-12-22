# KOSOLOLA — independent iOS pilot

Apple app ID 6850526581; bundle `com.kosolola.app`; team 78LT9HWP7D.
The app entry is bundled locally; the existing backend and independently
authenticated sessions are preserved. No Yamilook signing profile is reused.

## Internal TestFlight release

1. The Apple portal profile **KOSOLOLA iOS App Store CI** is app-specific.
   The distribution workflow uses the existing protected `ios-testflight`
   environment, retrieves the matching profile by name through the authorised
   ASC API, and checks bundle/team/expiry and production APNs entitlement.
   It never falls back to the Yamilook profile.
2. Run the KOSOLOLA iOS distribution workflow on main: operation
   upload-testflight, version 1.0, fresh build number.
   The workflow verifies the signed IPA before Apple upload.
3. Confirm build processing in App Store Connect, required encryption
   compliance information, then assign to internal test group. This does not
   submit to public App Review.

## Native incoming-call alerts

The KOSOLOLA settings expose explicit opt-in for native alerts (not PWA push).
The three namespaced actions fail closed on older function versions. The
production APNs key must be restricted to com.kosolola.app (never alter the
existing Yamilook keys). Set KOSOLOLA_APNS_PRIVATE_KEY, KOSOLOLA_APNS_KEY_ID
and KOSOLOLA_APNS_TEAM_ID in authorised Supabase Edge Function secrets only.
Never commit private keys or put them in the public application.

The tested additive SQL was applied through the authorised Supabase migration API as
`20261222054703_kosolola_native_call_push.sql`. The upgraded native-call-push
function is active at version 5. The SQL preserves the existing session
constraint and default topic. Physical-device delivery for each app must still be tested.
A successful signed build is not a successful push delivery. No APNs/CallKit
background answering or chat-message delivery is claimed: this phase provides
standard incoming-call alerts and foreground authenticated call retrieval.

## Device pilot

Test both apps on iPhones: login/logout, messages and voice notes, audio/video
calls, foreground/background/locked state, denial of notifications/camera/mic,
network reconnection, safe areas/keyboard, trusted invites, and MAGUELA
authorization. Verify Yamilook iOS/web/Android remain intact. No production
payments for tests. Complete wallet, privacy, account deletion, App Store
metadata and review requirements before external or public distribution.
