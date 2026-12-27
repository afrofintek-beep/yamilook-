"""Generate or inspect the isolated Apple app without modifying production sources."""
from pathlib import Path
import plistlib
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'kosolola-ios'))
import identity

kumosi = identity.PILOT[2]
identity.PILOT = ('com.kosolola.massa.pilot', 'MASSA TAP Piloto',
                  b'https://bloylbicrdmiuemdodpb.supabase.co')
original_verify = identity.verify


def verify(meta, config, scripts, pilot):
    def checked():
        found = False
        for content in scripts:
            if kumosi in content:
                raise ValueError('KUMOSI origin in MASSA TAP')
            found |= b'Gerar refer' in content
            yield content
        if not found:
            raise ValueError('Missing MASSA device test')
    original_verify(meta, config, checked(), pilot)


identity.verify = verify
if sys.argv[1] == 'prepare':
    root = Path('ios-kosolola/App')
    identity.project(root, True)
    ent = root / 'App/App.entitlements'
    values = plistlib.loads(ent.read_bytes())
    values.pop('aps-environment', None)
    assert 'TAG' in values['com.apple.developer.nfc.readersession.formats']
    ent.write_bytes(plistlib.dumps(values))
else:
    identity.archive(sys.argv[1], True)
