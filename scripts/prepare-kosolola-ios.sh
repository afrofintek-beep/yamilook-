#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Darwin ]]; then
  echo 'KOSOLOLA iOS preparation requires macOS and Xcode.' >&2
  exit 1
fi
: "${VITE_SUPABASE_URL:?Configure the authorised Supabase URL}"
: "${VITE_SUPABASE_PUBLISHABLE_KEY:?Configure the public (not service role) Supabase key}"
[[ ! -e ios-kosolola && ! -e dist-kosolola ]] || { echo 'Generated KOSOLOLA directories already exist; remove them explicitly before rebuilding.' >&2; exit 1; }

# Build the existing KOSOLOLA entry with its own local asset directory. No deployment.
export VITE_KUMOSI_PILOT="${KUMOSI_PILOT:-0}"
VITE_KOSOLOLA_IOS=true npm run build -- --outDir dist-kosolola
# Copy ONLY the committed iOS template, never an existing signed or locally modified build.
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
git archive HEAD ios | tar -x -C "$temp"
mv "$temp/ios" ios-kosolola

python3 - <<'PY'
from pathlib import Path
import os
import plistlib
import re

dist = Path('dist-kosolola')
entry = dist / 'papos-app/index.html'
shell = entry.read_text()
if 'data-brand="kosolola"' not in shell or not re.search(r'<script[^>]+type="module"[^>]+src="/assets/', shell):
    raise SystemExit('Expected the compiled, branded KOSOLOLA entry')
# Capacitor loads the actual HTML file on startup and falls back to index.html
# for local client-side routes. Normalise only the initial path before React
# and Supabase initialise; preserve query/fragment and subsequent routes.
initialise = """<script>(function(){var p=location.pathname;if(p==='/'||p==='/index.html'||p==='/papos-app/index.html'||p==='/papos-app'){history.replaceState(history.state,'','/papos-app/'+location.search+location.hash);}})();</script>"""
shell = shell.replace('<head>', '<head>'+initialise, 1)
if initialise not in shell:
    raise SystemExit('Could not initialise KOSOLOLA local route')
entry.write_text(shell)
(dist/'index.html').write_text(shell)
# The PWA worker is not used in the native release.
for worker in (dist/'sw.js', dist/'papos-app/sw.js'):
    worker.unlink(missing_ok=True)
base = Path('ios-kosolola/App/App')
plist = base/'Info.plist'
with plist.open('rb') as f:
    metadata = plistlib.load(f)
metadata['VoiceBaseURL'] = os.environ['VITE_SUPABASE_URL'].rstrip('/')
metadata['RingStatusURL'] = os.environ['VITE_SUPABASE_URL'].rstrip('/') + '/rest/v1/rpc/kosolola_still_ringing'
metadata['RingPublicKey'] = os.environ['VITE_SUPABASE_PUBLISHABLE_KEY']
metadata['CFBundleDisplayName'] = 'KOSOLOLA'
# VoIP only for actual incoming-call PushKit invites; media is the existing call transport.
metadata['UIBackgroundModes'] = sorted(set(metadata.get('UIBackgroundModes', [])) | {'voip', 'audio'})
app_delegate = base/'AppDelegate.swift'
source = app_delegate.read_text()
assert 'controller.bridge?.registerPluginInstance(YamilookVibrationPlugin())' in source
source = source.replace('controller.bridge?.registerPluginInstance(YamilookVibrationPlugin())', 'controller.bridge?.registerPluginInstance(YamilookVibrationPlugin())\n            controller.bridge?.registerPluginInstance(KosololaCallKitPlugin())\n            controller.bridge?.registerPluginInstance(KosololaNFCPlugin())\n            controller.bridge?.registerPluginInstance(KosololaKumosiPlugin())')
source = source.replace('        return true\n    }', '        KosololaCallCoordinator.shared.restore()\n        return true\n    }', 1)
app_delegate.write_text(source + '\n' + Path('scripts/kosolola-ios/CallKitBridge.swift').read_text() + '\n' + Path('scripts/kosolola-ios/LockedVoice.swift').read_text() + '\n' + Path('scripts/kosolola-ios/NFCBridge.swift').read_text() + '\n' + Path('scripts/kosolola-ios/KumosiBridge.swift').read_text())
metadata['NSBluetoothAlwaysUsageDescription'] = 'Encontrar outra pessoa próxima para trocar contactos KOSOLOLA, após confirmação.'
metadata['NFCReaderUsageDescription'] = 'Gravar e verificar o seu cartão KOSOLOLA numa etiqueta NFC.'
entitlements = base/'App.entitlements'
with entitlements.open('rb') as f:
    capabilities = plistlib.load(f)
capabilities['com.apple.developer.nfc.readersession.formats'] = ['TAG']
with entitlements.open('wb') as f:
    plistlib.dump(capabilities, f)
for key in ('NSCameraUsageDescription','NSMicrophoneUsageDescription','NSLocationWhenInUseUsageDescription'):
    metadata[key] = metadata[key].replace('Yamilook','KOSOLOLA')
with plist.open('wb') as f:
    plistlib.dump(metadata,f,sort_keys=False)
project = Path('ios-kosolola/App/App.xcodeproj/project.pbxproj')
contents = project.read_text()
if contents.count('PRODUCT_BUNDLE_IDENTIFIER = com.yamilook.app;') != 2:
    raise SystemExit('Unexpected Xcode template bundle IDs; review before generating.')
contents = contents.replace('PRODUCT_BUNDLE_IDENTIFIER = com.yamilook.app;', 'PRODUCT_BUNDLE_IDENTIFIER = com.kosolola.app;')
# Preserve production APNs entitlement; the distinct provisioning profile is
# checked against com.kosolola.app during signing.
if contents.count('CODE_SIGN_ENTITLEMENTS = App/App.entitlements;') != 2:
    raise SystemExit('Unexpected entitlements template; review before generating.')
project.write_text(contents)
PY

python3 scripts/kosolola-ios/permissions.py
# Use KOSOLOLA's existing brand asset, opaque and 1024x1024 for the app icon.
icon="ios-kosolola/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"
sips -s format jpeg -s formatOptions best public/papos-app/kosolola-icon-512.png --out "$temp/icon.jpg" >/dev/null
sips -s format png -z 1024 1024 "$temp/icon.jpg" --out "$icon" >/dev/null
KOSOLOLA_IOS=1 npx --no-install cap sync ios
python3 - <<'PY'
from pathlib import Path
import json
manifest = Path('ios-kosolola/App/CapApp-SPM/Package.swift')
package = manifest.read_text()
assert package.count('dependencies: [') == 2
package = package.replace('dependencies: [', 'dependencies: [\n        .package(url: "https://github.com/livekit/client-sdk-swift.git", exact: "2.21.0"),', 1)
package = package.replace('.product(name: "Capacitor",', '.product(name: "LiveKit", package: "client-sdk-swift"),\n                .product(name: "Capacitor",')
assert '.product(name: "LiveKit"' in package
manifest.write_text(package)
p = Path('ios-kosolola/App/App')
cfg = json.loads((p/'capacitor.config.json').read_text())
assert cfg['appId'] == 'com.kosolola.app'
assert cfg['appName'] == 'KOSOLOLA'
assert not cfg.get('server', {}).get('url')
assert cfg['server']['appStartPath'] == '/papos-app/index.html'
assert 'data-brand="kosolola"' in (p/'public/papos-app/index.html').read_text()
assert (p/'public/index.html').read_bytes() == (p/'public/papos-app/index.html').read_bytes()
assert not (p/'public/papos-app/sw.js').exists()
PY
echo 'KOSOLOLA native iOS project generated. Yamilook iOS sources are unchanged.'

if [[ "${KUMOSI_PILOT:-0}" == 1 ]]; then
  python3 scripts/kosolola-ios/identity.py prepare
fi

# Opt in for the MOKUBICO test build only, independent of KUMOSI signing.
if [[ "${MOKUBICO_SCREEN:-0}" == 1 && "${KUMOSI_PILOT:-0}" != 1 ]]; then
  python3 - <<'PY'
from pathlib import Path
import plistlib
p = Path('ios-kosolola/App/App')
app = p/'AppDelegate.swift'
marker = 'controller.bridge?.registerPluginInstance(KosololaCallKitPlugin())'
src = app.read_text()
assert src.count(marker) == 1
app.write_text(src.replace(marker,marker+'\n            controller.bridge?.registerPluginInstance(MokubicoScreenPlugin())')+'\n'+Path('scripts/kosolola-ios/MokubicoScreen.swift').read_text())
plist = p/'Info.plist'
cfg = plistlib.loads(plist.read_bytes())
cfg['UIBackgroundModes'] = sorted(set(cfg['UIBackgroundModes']) | {'screen-capture','audio'})
plist.write_bytes(plistlib.dumps(cfg))
PY
  if [[ "${MOKUBICO_BROADCAST:-0}" == 1 ]]; then
    ruby scripts/kosolola-ios/broadcast.rb
  fi
fi
