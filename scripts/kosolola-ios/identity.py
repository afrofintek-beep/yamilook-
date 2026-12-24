"""Verify the native identity and embedded auth origin before distribution."""
import json
import os
from pathlib import Path
import plistlib
import sys
import zipfile

PROD = ('com.kosolola.app', 'KOSOLOLA', b'https://rfayqekonkovfbkwjjum.supabase.co')
PILOT = ('com.kosolola.kumosi.pilot', 'KUMOSI Piloto', b'https://dvagmwmmuvheexhgtbys.supabase.co')


def verify(meta, config, scripts, pilot):
    bundle, name, origin = PILOT if pilot else PROD
    forbidden = PROD[2] if pilot else PILOT[2]
    if (meta.get('CFBundleIdentifier'), meta.get('CFBundleDisplayName')) != (bundle, name):
        raise ValueError('Wrong Apple app identity')
    if (config.get('appId'), config.get('appName')) != (bundle, name) or config.get('server', {}).get('url'):
        raise ValueError('Wrong Capacitor app identity or remote assets')
    found = False
    for script in scripts:
        if forbidden in script:
            raise ValueError('Unexpected Supabase origin')
        found |= origin in script
    if not found:
        raise ValueError('Missing Supabase origin')


def project(root, pilot):
    info = root / 'App/Info.plist'
    config = root / 'App/capacitor.config.json'
    pbx = root / 'App.xcodeproj/project.pbxproj'
    meta = plistlib.loads(info.read_bytes())
    cfg = json.loads(config.read_text())
    template = pbx.read_text()
    key = 'PRODUCT_BUNDLE_IDENTIFIER = ' + PROD[0] + ';'
    if template.count(key) != 2 or cfg['appId'] != PROD[0]:
        raise ValueError('Unexpected iOS template')
    if pilot:
        meta['CFBundleDisplayName'] = PILOT[1]
        cfg.update(appId=PILOT[0], appName=PILOT[1])
    bundle = PILOT[0] if pilot else PROD[0]
    verify(dict(meta, CFBundleIdentifier=bundle), cfg,
           (p.read_bytes() for p in (root / 'App/public/assets').glob('*.js')), pilot)
    if pilot:
        pbx.write_text(template.replace(key, key.replace(PROD[0], bundle)))
        info.write_bytes(plistlib.dumps(meta))
        config.write_text(json.dumps(cfg))


def archive(path, pilot):
    with zipfile.ZipFile(path) as ipa:
        entries = ipa.namelist()
        info, = [p for p in entries if p.startswith('Payload/') and p.endswith('.app/Info.plist') and p.count('/') == 2]
        base = info[:-len('Info.plist')]
        verify(plistlib.loads(ipa.read(info)), json.loads(ipa.read(base + 'capacitor.config.json')),
               (ipa.read(p) for p in entries if p.startswith(base + 'public/assets/') and p.endswith('.js')), pilot)


if __name__ == '__main__':
    pilot = {'0': False, '1': True}[os.environ['KUMOSI_PILOT']]
    arg = sys.argv[1]
    if arg in ('prepare', 'check'):
        if pilot != (arg == 'prepare'):
            raise ValueError('Operation mismatch')
        project(Path('ios-kosolola/App'), pilot)
    else:
        archive(arg, pilot)
