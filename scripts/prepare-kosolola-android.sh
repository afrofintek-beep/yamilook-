#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${VITE_SUPABASE_URL:?Configure Supabase URL}"
: "${VITE_SUPABASE_PUBLISHABLE_KEY:?Configure public Supabase key}"
# Local web assets are packaged into the standalone KOSOLOLA Android preview.
VITE_KOSOLOLA_ANDROID=true npm run build -- --outDir dist-kosolola
python3 - <<'PY'
from pathlib import Path
import shutil
p=Path('dist-kosolola/papos-app/index.html')
s=p.read_text()
assert 'data-brand="kosolola"' in s
initial="<script>(function(){var p=location.pathname;if(p==='/'||p==='/index.html'||p==='/papos-app/index.html'||p==='/papos-app'){history.replaceState(history.state,'','/papos-app/'+location.search+location.hash);}})();</script>"
s=s.replace('<head>','<head>'+initial,1)
p.write_text(s)
Path('dist-kosolola/index.html').write_text(s)
for worker in ['dist-kosolola/sw.js','dist-kosolola/papos-app/sw.js']:
 Path(worker).unlink(missing_ok=True)
shutil.copyfile('public/papos-app/kosolola-icon-512.png','android/app/src/main/res/drawable/kosolola_launcher.png')
PY
KOSOLOLA_ANDROID=1 npx --no-install cap sync android
