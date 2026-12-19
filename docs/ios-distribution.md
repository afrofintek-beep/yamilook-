# YAMILOOK iOS distribution

The iOS target uses the existing Capacitor configuration and the bundle ID
`com.yamilook.app`. Its WebView opens `https://www.yamilook.com` so the app
uses the production sign-in and web routes. Test the deployed site inside the
TestFlight app, including sign-in and recovery, registration, calling, media
permissions and sharing, before sending a build to review.

## Connect the Apple account

1. In [App Store Connect](https://appstoreconnect.apple.com/), find the existing
   Yamilook app for `com.yamilook.app`, or create the app record after
   registering the identifier with the owning Apple team.
2. In **Users and Access → Integrations → App Store Connect API**, the Account
   Holder enables API access if needed. Generate a team key with the
   **Developer** role for build uploads and a separate team key with the
   **App Manager** role for App Review. Team keys apply across the Apple team's
   apps according to their role. The workflow selects Yamilook by its exact
   bundle ID.
3. On a trusted Mac, export the **Apple Distribution** certificate and its
   private key from Keychain Access as a password-protected `.p12`. Download
   the matching **App Store Connect** distribution provisioning profile for
   `com.yamilook.app` from Apple Developer.
4. In the
   [repository's environment settings](https://github.com/afrofintek-beep/yamilook-/settings/environments),
   create `ios-testflight` and `ios-app-review`. Limit deployment branches to
   `main`. Set the following values directly in GitHub. Save each `.p8` securely
   when Apple makes it available for download.

| Environment | Kind | Name | Value |
| --- | --- | --- | --- |
| Both | Secret | `ASC_KEY_ID` | Apple API key ID for that environment |
| Both | Secret | `ASC_ISSUER_ID` | App Store Connect API issuer ID |
| Both | Secret | `ASC_PRIVATE_KEY` | Full multiline contents of the matching `.p8` file |
| `ios-testflight` | Secret | `IOS_DISTRIBUTION_P12_BASE64` | Base64-encoded distribution `.p12` |
| `ios-testflight` | Secret | `IOS_DISTRIBUTION_P12_PASSWORD` | Password used to export the `.p12` |
| `ios-testflight` | Secret | `IOS_APP_STORE_PROFILE_BASE64` | Base64-encoded App Store `.mobileprovision` |
| `ios-testflight` | Variable | `APPLE_TEAM_ID` | Apple Developer team ID |
| `ios-testflight` | Variable | `VITE_SUPABASE_URL` | Yamilook production Supabase URL |
| `ios-testflight` | Variable | `VITE_SUPABASE_PUBLISHABLE_KEY` | Yamilook production public client key |
| `ios-testflight` | Variable | `VITE_SUPABASE_PROJECT_ID` | Production project ref, if used by the web deployment |

On macOS, encode a signing file for direct paste into the matching GitHub secret
with `base64 -i /path/to/file | tr -d '\n' | pbcopy`.
Keep signing material in the credential store. Use the same public client key
as the web deployment for the Supabase variable.

## Run from GitHub Actions

Open **Actions → YAMILOOK iOS distribution → Run workflow** on `main`.

| Operation | Result |
| --- | --- |
| `validate` | Compile an unsigned iOS app with dummy web build variables |
| `upload-testflight` | Sign and export the exact version and build number, then upload for Apple to process |
| `check-review` | Check that the exact build and the prepared iOS App Store version can be matched without changing Apple data |
| `submit-review` | Attach that build, submit the version to App Review, and keep public release manual |

Choose an unused build number when uploading the same version again. Wait for
Apple to finish processing, assign the build to the intended TestFlight group,
and test it on an iPhone. For a public submission, prepare the matching App
Store version with screenshots, required metadata, App Review contact and
test-account details, privacy and export-compliance answers, and **Manually
release this version** selected. Run `check-review`, then run `submit-review`
with the same version and build number. Apple validates the listing and
compliance when the submission is sent.

If Apple rejects a request after the build has been attached or the review
draft has been created, correct the issue in App Store Connect and rerun with
the same version and build. The workflow reuses its matching draft and stops
if the draft includes additional items or the version already has a different
build. After approval, release the version from App Store Connect.
