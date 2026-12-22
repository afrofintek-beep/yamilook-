# KOSOLOLA — independent iOS pilot

Proposed identity: KOSOLOLA / `com.kosolola.app` / version 1.0.0. Confirm availability in Apple Developer before creating a provisioning profile. A distinct app identity and sandbox separate the two installed apps. The existing KOSOLOLA SPA, authorised backend and account model are preserved; no auth, database, payments, DNS or deployment changes are required to prepare this unsigned build.

## Generate and validate

Run on macOS with the existing Xcode/Capacitor toolchain, Node 22 and npm. After `npm ci`, set the authorised **public** Supabase URL/publishable key, never a service-role key; run `bash scripts/prepare-kosolola-ios.sh`. The dedicated workflow uses placeholder configuration only and compiles the unsigned app. It does not contact Apple or production accounts. Native assets are generated into ignored directories; the Yamilook target does not change. To rebuild, remove only the generated directories first.

The initial entry is bundled locally and normalised to /papos-app/ before authentication; no remote live-reload URL or web update worker is used in this target. Existing web/PWA behavior remains unchanged. Release updates should be distributed through the native build process.

## TestFlight gates (not done by this PR)

1. Register the explicit Bundle ID and a distinct app record in the AFROFINTEK Apple Developer / App Store Connect account. Use a dedicated app signing profile, not Yamilook's. Configure a separate release environment with authorised public backend settings and protected signing credentials. Confirm Apple minimum SDK requirements.
2. Review iOS wallet/payment features and Apple policies before distributing any chargeable flows. Verify privacy metadata, account deletion, reporting/blocking, support URL, screenshots, sign-in requirements and demo reviewer account. Do not misrepresent encryption or payment status.
3. Enable notifications only after the server associates each token with the correct app topic (currently the native push implementation is Yamilook-specific). Add KOSOLOLA APNs credentials/configuration, separate topic and profile. Validate call delivery with app foreground/background/closed. CallKit/PushKit is separate work; web push is not sufficient in the iOS app. No APNs entitlement or web push registration in this first build.
4. Exercise two separate iPhones/accounts: startup, same account login without copying sessions, logout, trusted invite and password recovery, messages, images/files/voice notes, microphone and camera permission denied/accepted, voice/video calls, interruptions, safe area and keyboard, offline/reconnect, AFROLOC/NJILA and MAGUELA authorization, wallet read-only and sandbox-only payment checks. Verify external links/callbacks and deletion. Do not send real payments as a validation step.
5. Confirm no Yamilook web, iOS or Android regressions. Sign a build with the distinct Apple identity, upload to TestFlight internal testing, and verify processing plus device tests before external testing or App Review.

An unsigned compile is not proof of an installed app or working calls. This PR is preparation for a device pilot, not a public release.
