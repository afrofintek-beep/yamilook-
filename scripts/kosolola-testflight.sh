#!/usr/bin/env bash
set -euo pipefail

bundle_id=com.kosolola.app
if [[ "${MASSA_TAP_PILOT:-0}" == 1 ]]; then
  [[ "${KUMOSI_PILOT:-0}" == 0 ]]
  bundle_id=com.kosolola.massa.pilot
elif [[ "${KUMOSI_PILOT:-0}" == 1 ]]; then
  bundle_id=com.kosolola.kumosi.pilot
fi
project=ios-kosolola/App/App.xcodeproj
runner_temp="${RUNNER_TEMP:-${TMPDIR:-/tmp}}"
archive="$runner_temp/Kosolola.xcarchive"
export_dir="$runner_temp/kosolola-export"

require() {
  for name in "$@"; do
    if [[ -z "${!name:-}" ]]; then
      printf 'Missing GitHub environment value: %s\n' "$name" >&2
      exit 1
    fi
  done
}

case "${1:-}" in
  validate)
    require RELEASE_VERSION BUILD_NUMBER
    if [[ ! "$RELEASE_VERSION" =~ ^[0-9]+(\.[0-9]+){1,2}$ ||
          ! "$BUILD_NUMBER" =~ ^[1-9][0-9]{0,3}(\.[0-9]{1,2}){0,2}$ ]]; then
      echo 'Enter a version such as 1.0.0 and an unused build number such as 1.' >&2
      exit 1
    fi
    ;;
  sign)
    require APPLE_TEAM_ID IOS_DISTRIBUTION_P12_BASE64 IOS_DISTRIBUTION_P12_PASSWORD
    umask 077
    signing_dir="$(mktemp -d "$RUNNER_TEMP/kosolola-signing.XXXXXX")"
    trap 'rm -rf "$signing_dir"' EXIT
    keychain="$RUNNER_TEMP/kosolola-signing.keychain-db"
    keychain_password="$(openssl rand -hex 32)"

    printf '%s' "$IOS_DISTRIBUTION_P12_BASE64" | base64 -D > "$signing_dir/distribution.p12"
    if [[ "$bundle_id" == com.kosolola.massa.pilot ]]; then
      [[ "$APPLE_TEAM_ID" == 78LT9HWP7D ]]
      REVIEW_OPERATION=download-profile PROFILE_PATH="$signing_dir/profile.mobileprovision" node scripts/ios-app-review.mjs
    elif [[ "${KUMOSI_PILOT:-0}" == 1 ]]; then
      require KUMOSI_APP_STORE_PROFILE_BASE64
      printf '%s' "$KUMOSI_APP_STORE_PROFILE_BASE64" | base64 -D > "$signing_dir/profile.mobileprovision"
    elif ! REVIEW_OPERATION=download-profile KOSOLOLA_PROFILE=1 PROFILE_PATH="$signing_dir/profile.mobileprovision" node scripts/ios-app-review.mjs; then
      echo 'Cannot fetch the active profile from Apple. Checking the stored profile instead.' >&2
      require KOSOLOLA_APP_STORE_PROFILE_BASE64
      printf '%s' "$KOSOLOLA_APP_STORE_PROFILE_BASE64" | base64 -D > "$signing_dir/profile.mobileprovision"
    fi
    unset ASC_PRIVATE_KEY ASC_KEY_ID ASC_ISSUER_ID
    security cms -D -i "$signing_dir/profile.mobileprovision" > "$signing_dir/profile.plist"
    profile_uuid="$(python3 - "$signing_dir/profile.plist" "$bundle_id" "$APPLE_TEAM_ID" <<'PY'
import datetime
import plistlib
import re
import sys

path, bundle_id, team_id = sys.argv[1:]
with open(path, 'rb') as file:
    profile = plistlib.load(file)

entitlements = profile['Entitlements']
if (team_id not in profile['TeamIdentifier'] or
        entitlements.get('com.apple.developer.team-identifier') != team_id or
        entitlements.get('application-identifier', '').split('.', 1)[-1] != bundle_id):
    sys.exit('The provisioning profile does not match the KOSOLOLA bundle ID and Apple team.')
if (profile.get('ProvisionedDevices') or profile.get('ProvisionsAllDevices') or
        entitlements.get('get-task-allow') is not False):
    sys.exit('Use an App Store distribution provisioning profile.')
if bundle_id == 'com.kosolola.massa.pilot':
    if profile.get('Name') != 'MASSA TAP Piloto App Store' or team_id != '78LT9HWP7D':
        sys.exit('Unexpected MASSA TAP distribution profile')
elif entitlements.get('aps-environment') != 'production':
    sys.exit('Enable Push Notifications on com.kosolola.app and renew KOSOLOLA_APP_STORE_PROFILE_BASE64 for production APNs.')
if 'TAG' not in entitlements.get('com.apple.developer.nfc.readersession.formats', []):
    sys.exit('Enable NFC Tag Reading on com.kosolola.app and renew the KOSOLOLA App Store provisioning profile.')
expiration = profile['ExpirationDate'].replace(tzinfo=datetime.timezone.utc)
if expiration <= datetime.datetime.now(datetime.timezone.utc):
    sys.exit('The Apple provisioning profile has expired.')
uuid = profile['UUID']
if not re.fullmatch(r'[0-9a-fA-F-]{36}', uuid):
    sys.exit('Invalid provisioning profile UUID.')
print(uuid)
PY
)"

    security create-keychain -p "$keychain_password" "$keychain"
    security set-keychain-settings -lut 3600 "$keychain"
    security unlock-keychain -p "$keychain_password" "$keychain"
    security import "$signing_dir/distribution.p12" -P "$IOS_DISTRIBUTION_P12_PASSWORD" -A -t cert -f pkcs12 -k "$keychain"
    security set-key-partition-list -S apple-tool:,apple: -s -k "$keychain_password" "$keychain" >/dev/null
    security list-keychains -d user -s "$keychain"
    if ! security find-identity -v -p codesigning "$keychain" | grep -Fq 'Apple Distribution'; then
      echo 'The imported file must include a valid Apple Distribution certificate and its private key.' >&2
      exit 1
    fi

    for profile_dir in "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles" "$HOME/Library/MobileDevice/Provisioning Profiles"; do
      mkdir -p "$profile_dir"
      cp "$signing_dir/profile.mobileprovision" "$profile_dir/$profile_uuid.mobileprovision"
    done
    printf 'YAMILOOK_PROFILE_UUID=%s\n' "$profile_uuid" >> "$GITHUB_ENV"
    ;;
  archive)
    require APPLE_TEAM_ID YAMILOOK_PROFILE_UUID RELEASE_VERSION BUILD_NUMBER
    xcodebuild -project "$project" -scheme App -configuration Release \
      -destination 'generic/platform=iOS' -archivePath "$archive" -quiet \
      MARKETING_VERSION="$RELEASE_VERSION" CURRENT_PROJECT_VERSION="$BUILD_NUMBER" \
      YAMILOOK_SIGNING_TEAM="$APPLE_TEAM_ID" YAMILOOK_SIGNING_STYLE=Manual \
      YAMILOOK_SIGNING_IDENTITY='Apple Distribution' YAMILOOK_SIGNING_PROFILE="$YAMILOOK_PROFILE_UUID" \
      archive

    options="$RUNNER_TEMP/kosolola-export-options.plist"
    python3 - "$options" "$bundle_id" "$APPLE_TEAM_ID" "$YAMILOOK_PROFILE_UUID" <<'PY'
import plistlib
import sys

path, bundle_id, team_id, profile_uuid = sys.argv[1:]
with open(path, 'wb') as file:
    plistlib.dump({
        'destination': 'export',
        'manageAppVersionAndBuildNumber': False,
        'method': 'app-store-connect',
        'provisioningProfiles': {bundle_id: profile_uuid},
        'signingCertificate': 'Apple Distribution',
        'signingStyle': 'manual',
        'teamID': team_id,
    }, file)
PY
    xcodebuild -exportArchive -archivePath "$archive" -exportPath "$export_dir" \
      -exportOptionsPlist "$options" -quiet
    ;;
  upload)
    require ASC_KEY_ID ASC_ISSUER_ID ASC_PRIVATE_KEY RELEASE_VERSION BUILD_NUMBER
    if [[ ! "$ASC_KEY_ID" =~ ^[A-Z0-9]+$ ]]; then
      echo 'Invalid App Store Connect API key ID.' >&2
      exit 1
    fi
    shopt -s nullglob
    ipas=("$export_dir"/*.ipa)
    if [[ "${#ipas[@]}" != 1 ]]; then
      echo 'The archive export must contain exactly one IPA.' >&2
      exit 1
    fi

    verification_dir="$(mktemp -d "$RUNNER_TEMP/kosolola-verify.XXXXXX")"
    unzip -q "${ipas[0]}" -d "$verification_dir"
    apps=("$verification_dir"/Payload/*.app)
    [[ "${#apps[@]}" == 1 ]] || exit 1
    codesign --verify --deep --strict "${apps[0]}"
    codesign -d --entitlements :- "${apps[0]}" > "$verification_dir/entitlements.plist" 2>/dev/null
    python3 - "${apps[0]}" "$verification_dir/entitlements.plist" "$bundle_id" "$RELEASE_VERSION" "$BUILD_NUMBER" <<'PY'
import json, pathlib, plistlib, sys
app, ent_path, bundle, version, build = sys.argv[1:]
p = pathlib.Path(app)
with (p/'Info.plist').open('rb') as f:
    meta = plistlib.load(f)
assert meta['CFBundleIdentifier'] == bundle
assert meta['CFBundleDisplayName'] == ('MASSA TAP Piloto' if bundle == 'com.kosolola.massa.pilot' else 'KUMOSI Piloto' if bundle == 'com.kosolola.kumosi.pilot' else 'KOSOLOLA')
assert meta['CFBundleShortVersionString'] == version
assert meta['CFBundleVersion'] == build
with open(ent_path,'rb') as f:
    ent = plistlib.load(f)
if bundle == 'com.kosolola.massa.pilot':
    assert 'aps-environment' not in ent
    assert 'TAG' in ent['com.apple.developer.nfc.readersession.formats']
    assert ent['com.apple.developer.team-identifier'] == '78LT9HWP7D'
else:
    assert ent['aps-environment'] == 'production'
assert ent['application-identifier'].split('.',1)[-1] == bundle
cfg = json.loads((p/'capacitor.config.json').read_text())
assert cfg['appId'] == bundle and not cfg.get('server',{}).get('url')
assert 'data-brand="kosolola"' in (p/'public/papos-app/index.html').read_text()
PY
    rm -rf "$verification_dir"
    umask 077
    private_keys="$HOME/.appstoreconnect/private_keys"
    mkdir -p "$private_keys"
    key="$private_keys/AuthKey_$ASC_KEY_ID.p8"
    trap 'rm -f "$key"' EXIT
    printf '%s\n' "$ASC_PRIVATE_KEY" > "$key"
    if [[ "$bundle_id" == com.kosolola.massa.pilot ]]; then
      python3 scripts/massa-devices/apple.py "${ipas[0]}"
    else
      python3 scripts/kosolola-ios/identity.py "${ipas[0]}"
    fi
    xcrun altool --upload-app --type ios --file "${ipas[0]}" \
      --apiKey "$ASC_KEY_ID" --apiIssuer "$ASC_ISSUER_ID"
    printf 'Apple accepted upload of iOS build %s (%s). Check TestFlight for processing status.\n' \
      "$RELEASE_VERSION" "$BUILD_NUMBER" >> "$GITHUB_STEP_SUMMARY"
    ;;
  *)
    echo 'Usage: bash scripts/kosolola-testflight.sh {validate|sign|archive|upload}' >&2
    exit 1
    ;;
esac
