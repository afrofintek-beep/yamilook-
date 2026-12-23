"""Run on the YAMILOOK build checkout after Capacitor sync."""
from pathlib import Path
import plistlib

base = Path('ios/App/App')
delegate = base / 'AppDelegate.swift'
plist = base / 'Info.plist'
metadata = plistlib.loads(plist.read_bytes())
assert metadata['CFBundleIdentifier'] in ('$(PRODUCT_BUNDLE_IDENTIFIER)', 'com.yamilook.app')
source = delegate.read_text()
marker = '// Generated YAMILOOK CallKit bridge'
source = source.split(marker)[0].rstrip()
hook = 'controller.bridge?.registerPluginInstance(YamilookVibrationPlugin())'
registration = 'controller.bridge?.registerPluginInstance(KosololaCallKitPlugin())'
restore = 'KosololaCallCoordinator.shared.restore()'
assert source.count(hook) == 1 and '        return true' in source
if registration not in source:
    source = source.replace(hook, hook + '\n            ' + registration)
if restore not in source:
    source = source.replace('        return true', '        ' + restore + '\n        return true', 1)
bridge = Path('scripts/kosolola-ios/CallKitBridge.swift').read_text()
# Keep the shared Capacitor plugin identifier. Each app has its own defaults.
bridge = bridge.split('\n', 1)[1].replace('KOSOLOLA', 'YAMILOOK').replace('kosolola.voip.enabled', 'yamilook.voip.enabled')
assert 'import CallKit' in bridge and 'import PushKit' in bridge
metadata['UIBackgroundModes'] = sorted(set(metadata.get('UIBackgroundModes', [])) | {'voip', 'audio'})
delegate.write_text(source + '\n' + marker + '\n' + bridge)
plist.write_bytes(plistlib.dumps(metadata, sort_keys=False))
