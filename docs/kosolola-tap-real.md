# KOSOLOLA TAP real

The profile card uses the existing afro_card_action RPC, public profile view and contact request workflow. There are no fictitious users or simulated NFC operations in this change.

The card can be shared through the browser share sheet, QR, clipboard or a physical NDEF tag. iOS builds register KosololaNFC, which checks device availability, refuses occupied or read-only tags, checks capacity, writes the HTTPS URL and reads it back before reporting success. Use a blank NDEF-formatted NTAG213/215/216. No permanent tag lock is applied. NFC tags contain only the card URL. Suspensions and revocations are enforced by the existing server resolver, not by changing the tag. Existing contacts and previously opened profile links remain valid.

Web NFC remains available in supported Android browsers. Safari uses QR and link sharing. An iPhone cannot replace a passive tag by this implementation. Background native reading opens the HTTPS card link and requires login to view the profile. The native app offers tag writing; cross-device authentication and contact exchange still require validation with real test accounts.

## iOS build

prepare-kosolola-ios.sh includes the Swift plugin in the existing KOSOLOLA target only. It adds NFCReaderUsageDescription and the TAG entitlement while preserving APNs. Enable Near Field Communication Tag Reading for com.kosolola.app and renew its App Store provisioning profile before upload. The signing script checks TAG. Do not reuse the Yamilook profile. No changes are needed to the existing card SQL migration.

## Release checks

Use the PR's unsigned macOS build for compile validation. Before TestFlight distribution, verify two real test accounts, login return URL, one outgoing contact request and recipient acceptance, each model's pause/resume/revoke, QR equivalence, and no payment or AFROLOC access. On hardware verify a blank tag, an occupied tag, a locked tag, insufficient space, removal during writing, cancellation and rereading. A timeout can occur after a physical write; reread the tag before retrying. Check native unavailable devices still show QR and copy controls.

No production deployment, migration, payment, order or TestFlight upload is performed by this change. Portuguese native NFC prompts are provided; localisation and physical validation remain release work.
