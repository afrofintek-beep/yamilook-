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

## Message push + CallKit pilot (next build)

Message push and CallKit are separate explicit opt-ins after enabling native
alerts. The message outbox observes database inserts (including messages from
web and scheduled send), has no message text or sender name, rechecks session,
membership, mute/block/read/deletion/expiry, and claims each device/message at
most once. It is best-effort (no retry after an ambiguous APNs response). The
worker needs no shared service-role credential in pg_net: a DB-created one-use
UUID expires after 30 seconds and only a service-role RPC can claim a batch.

Deployment completed: SQL migration `20261222061921_kosolola_message_callkit.sql`,
message worker version 1, native-call-push version 6, dispatcher migration
`20261222062042_kosolola_message_push_schedule.sql` (every 10 seconds).
The one-time nonce dry run returned HTTP 204 and the scheduler ran successfully.
No opted-in devices existed at deployment; physical APNs delivery is unverified. Keep YAMILOOK APNs credentials and its
existing alerts untouched. TestFlight APNs use production topics. The VoIP topic
must be accepted by the Apple key; if not, normal call alert is the fallback.
Roll back by unscheduling dispatcher and stopping pilot device opt-ins before
reverting code. Do not delete authentication tables.

The native CallKit provider reports real PushKit invites immediately with a
generic caller label and no sensitive contact info. It uses the existing authenticated
direct-call transport. Answering requires the WebView awake, an authenticated
ringing member, and a successful media connection. If not ready, the native action
fails rather than falsely connecting. A locked or force-quit iPhone may not
allow WKWebView media to start; native media SDK/signaling is not part of this
pilot. Group calls continue to use the existing alerts. Native decline when
the WebView is suspended is local only until the JS transport can reconcile;
caller timeout still applies. Validate two real iPhones before enabling wider
distribution: incoming with app active/background/locked/cold, expiry/duplicate,
answer/decline/mute/end, camera/microphone denial, screen lock mid-call, Focus,
token rotation, logout/switch, blocked and muted chat, notification tap,
YAMILOOK/MAGUELA compatibility. No public submission implied.

### Build 1.0 (2) upload record

GitHub Actions run 50990463247 completed successfully. Apple delivery UUID
`a0c0db9b-c5d7-498a-baa6-477cc0e5395c` (66,595,727 bytes, no errors; future SDK warning).
App Store Connect initially reported Processing. The release marker is historical;
its one-off automatic push trigger has been removed. Continue using protected
manual dispatch for subsequent builds. No physical-device delivery claimed.
