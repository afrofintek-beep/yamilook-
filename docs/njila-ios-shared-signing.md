# NJILA TestFlight through the existing Apple signing environment

NJILA lives in a separate private repository. Its local iOS workflow has no Apple identity. The manually triggered `NJILA iOS distribution` workflow runs here so the existing `ios-testflight` Apple secrets can be used in place; it never exports those secrets to NJILA or logs them.

The source is pinned to NJILA commit `48cee799593a95d926c3ac522fb6596b17a6be5e` (PR #184), whose simulator compilation passed. Updating the source requires reviewing and editing both pinned SHA occurrences in the workflow. The broader NJILA CI has outstanding E2E failures; successful compilation is not functional validation or App Store approval.

## One-time configuration

1. Authorize a dedicated **read-only** deploy key on `afrofintek-beep/njila`. Do not enable write access. Store its private half as `NJILA_SOURCE_READ_KEY` in this repository's `ios-testflight` environment.
2. Store the already generated **NJILA iOS App Store CI** profile for `com.njilamaps.app` as `NJILA_APP_STORE_PROFILE_BASE64` in that environment. Do not replace `IOS_APP_STORE_PROFILE_BASE64`, which belongs to YAMILOOK.
3. Set `NJILA_IOS_ENV_JSON` to NJILA's public VITE production configuration, as specified by NJILA's `scripts/build-ios.mjs`. Do not reuse YAMILOOK's Supabase settings and do not set `NJILA_IOS_PREVIEW`.
4. Retain all existing environment protections. The source deploy key only permits reading NJILA and checkout removes it before npm or signing steps.

## Execution

Run the workflow on `main` with `validate` first. It checks the exact source, builds production web assets, syncs Capacitor and compiles for iPhone without signing. Then run `upload-testflight` with an unused NJILA build number. The signing script checks the Apple team, NJILA bundle ID, App Store profile type and expiry before archiving. Upload uses Apple's altool and the existing App Store Connect key.

The workflow does not execute on pull requests or pushes, alter the other apps' workflows, change production web deployments, publish to the App Store, or create APNs keys. Confirm processing and availability in NJILA's TestFlight page after a successful upload. GPS, offline routes and camera/voice permissions still require iPhone tests.

## Current activation status

Prepared, not activated. Read-only source access, the profile in the shared environment, production settings, validation run and signed upload remain pending. No NJILA TestFlight upload is claimed.
