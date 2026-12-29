# KOSOLOLA KUMOSI — Ligar por perto

KUMOSI exchanges existing KOSOLOLA card references between nearby iOS and Android devices using Bluetooth LE GATT. No NFC card or Google Nearby SDK is required. A host selects an active card and explicitly enables visibility. A visitor explicitly scans, selects a discovered device, reads its card reference and resolves the public profile through the authenticated server. Sending the existing friend request is a separate explicit action. The recipient must accept through the existing contact workflow. Existing contact policies, blocking and duplicate handling remain in force.

Bluetooth discovery is a transport, not identity verification or a measurement of physical distance. Advertisements carry only service UUID b07f4270-4df5-478a-9616-8ba38ac46e21. Its read-only characteristic b07f4271-4df5-478a-9616-8ba38ac46e21 carries the 16 raw UUID bytes in network order, fitting the default ATT payload. The card is a shareable bearer reference, just as its QR. Anyone nearby can read and keep it while the host is visible. Show the server-resolved profile and ask people to check the name and username on the other phone. Do not auto-add contacts on radio discovery or trust names from BLE advertisements. Revocation blocks future resolution, but does not erase previous links or contacts.

Both implementations stop on explicit stop, app background, departure from the view, or 120-second expiry. Connecting/reading times out after 15 seconds. No device identifiers or discovery history are persisted. No address, AFROLOC permission, MASSA payment or account credential is sent over BLE. The server must be online for profile lookup and contact operations. Discovery itself can run without Internet. Web and unsupported hardware use the QR and pasted card link. Android devices without peripheral advertising support can scan a hosting iPhone instead.

Entry point is /papos-app/kumosi and the KUMOSI button in the user's profile. iOS adds the CoreBluetooth usage description to the existing generated KOSOLOLA target. Android registers the native bridge and adds runtime Bluetooth permissions (location permission for scanning on older Android). No GPS coordinates are collected. The standalone KOSOLOLA Android preview uses KOSOLOLA_ANDROID=1, packaged local assets and com.kosolola.app.preview, preserving the Yamilook build identity by default.

Build validation uses scripts/prepare-kosolola-ios.sh and scripts/prepare-kosolola-android.sh. CI APKs use example.supabase.co and are compile evidence only, not functional test releases. Runtime validation requires authorised backend configuration, an applied AFROFINTEK CARD migration, two real test accounts and physical devices. No server migration or production release is included in this PR. Native system error messages use the app's Portuguese UI fallback. Full localisation and iOS/Android physical interoperability remain release validations.

Physical acceptance must cover both directions (iPhone hosting / Android scanning, then reverse), permission denial, Bluetooth off, cancellation, foreground/background, two-minute timeout, three model variants, wrong person rejection, suspended/revoked card, duplicate request, blocked contact, recipient refusal and acceptance, and successful visibility of the resulting contact on both accounts. A QR scan must resolve to the same profile. This implementation does not claim offline contact creation or automatic NFC phone-to-phone exchange.

## Authorised pilot and tonal identity (December 2026)

The new AccessGate denies access on missing migration, failed status request, pending,
expired, denied or suspended approval. Administrators manage requests from the KUMOSI
screen (including when they themselves have no pilot grant). Approval lasts 30 days;
renewal uses the same approval action. Decisions are audited server-side. Revocation
is represented by suspension, which removes sessions and blocks new ones. Existing
contacts are retained. Status refresh runs every 15 seconds; server operations always
check current grants. Both parties require approval. The server issues a random
120-second session UUID for Bluetooth instead of broadcasting the durable card token.
The native 16-byte transport is unchanged. Session lookup, active-card state, blocks,
expiry and explicit contact submission are checked on the server. Incoming cross
requests are never auto-accepted. The existing consent/acceptance flow remains.

Ordinary card QR/links remain outside this pilot permission, as do normal contact
requests. IMPORTANT: earlier native KUMOSI builds broadcast durable card links and
cannot be retroactively made permission-aware by this migration. Retire the old
TestFlight/build distribution before a controlled pilot; do not claim universal
restriction while old builds remain usable. The new Bluetooth protocol intentionally
does not resolve legacy card tokens. No production migration or release was performed.

The interface uses the approved teal tonal concept, a vector human connection icon,
Bluetooth and proximity-pin action icons, wrapping buttons and RTL for Arabic. The
pin is a metaphor; no GPS coordinates are read. Brand names remain unchanged. The
KOSOLOLA name is a plain-text endorsement, not a newly traced official logo. Production
brand exports still need the official master. No generated presentation is embedded
as UI. Native OS controls follow the OS language; the custom iOS Bluetooth permission
usage description is still Portuguese and needs localized InfoPlist resources before
a fully multilingual native release. Custom native errors are mapped to translated
application messages.

All KUMOSI application copy is supplied for the ten enabled languages: pt, en, fr,
ar, am, sw, ln, yo, sn, zu. Translation presence tests are not linguistic certification;
native-speaker review, especially am/ln/yo/sn/zu, remains required before release.
kmb/umb/kg remain unavailable under the application's existing rollout policy.

Local checks: 14 Vitest cases (access gate, exchange, locale coverage) and a PGlite
integration test with anonymous access, two users and an administrator. Physical
Bluetooth, assistive technology and on-device typography are not verified by these.
Apply the migration to staging first, then repeat both directions of the device matrix.

Final local validation: web build and TypeScript passed. The global UI-source coverage
check reports eight pre-existing dynamic calls in MentorDialogue, PaposProfile and
AdminMentors; none are in the new KUMOSI files. The KUMOSI tests still pass.

## Canonical diagonal symbol

The approved KUMOSI mark places the dark figure upper-left and the lighter figure
lower-right, joined by two curved arcs. `public/kumosi/symbol.svg` is the shared
vector artwork for the interface and future communications. `KumosiSymbol` uses
that asset in the pilot header; the compact version inside buttons draws the same
geometry in the text colour, so it stays visible on any button. Its square viewBox prevents
stretching in iOS, Android and web bundles. It is decorative beside translated
text; no interface wording is baked into the artwork. The KOSOLOLA corporate logo
is unchanged. Earlier generated boards are historical proposals, not current assets.

## Motion

`KumosiScene` animates the canonical symbol from real state only. It is decorative
(`aria-hidden`); the status text says the same in words.

| Scene | When |
| --- | --- |
| `searching` | Scan active. Both arcs travel around the two people; one light per device received from the radio. The position of a light is not a direction or a distance. |
| `reading` | A card is being read or verified. |
| `hosting` | Own card being advertised. |
| `sent` | Request confirmed by the server: the first half of the circle is drawn. |
| `connected` | The contact exists on the server: the circle closes, once. Never shown for an existing contact or a failed acceptance. |

While waiting, the screen refetches contacts (sender) or requests (host) every four
seconds for at most three minutes, only when visible. Movement uses transform and
opacity, plus one short stroke change. `prefers-reduced-motion` shows still frames.


## Automatic proximity — isolated staging experiment

The new "Ligar por perto" action starts foreground BLE advertising and scanning
at the same time, only for the explicit KUMOSI pilot build targeting the staging
Supabase origin. On production builds the separate host and scan controls remain
available and the automatic action is not enabled. Starting discovery does not
send a contact request. Selecting a nearby device reads an ephemeral reference,
then the backend checks both accounts' permissions before revealing the card.
The existing explicit request and acceptance steps remain mandatory. The
transmitted reference lasts no more than 120 seconds; stopping, leaving the
screen or backgrounding ends the native session. The host reference is not
discarded when a nearby device is read in automatic mode. If a device cannot
advertise and scan concurrently, stop and use the existing manual controls.

Acceptance on physical devices (all using isolated staging accounts/builds):

- iPhone + Redmi, then iPhone + iPhone: start automatic proximity on both.
  Each sees the other without having to choose complementary roles.
- Select a card on each phone; the other phone remains discoverable. No contact
  exists until one sends a request and the other accepts it.
- Confirm denial, expired/suspended access, timeout, stop, background, denied
  radio permissions and Bluetooth off; no unintended contact is created.
- Verify visible button labels in every state, and scroll the entire screen
  without content overlapping the status or home bars.
- Test manual host/scan and the unchanged QR path as fallbacks.

Do not merge, promote an iOS build, or release an Android package to production
before the staging CI and physical-device checks pass and release is authorized.
