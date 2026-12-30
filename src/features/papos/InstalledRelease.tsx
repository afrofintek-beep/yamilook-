import { useEffect, useState } from 'react';
import { hasKumosi, kumosi } from '@/features/kumosi/bridge';

export function InstalledRelease() {
  const [release, setRelease] = useState('');
  useEffect(() => {
    let mounted = true;
    if (hasKumosi()) void kumosi.appInfo().then(({ name, version, build }) => {
      if (mounted && version && build) setRelease(`${name} · ${version} (${build})`);
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);
  return release ? <p className="text-sm font-medium" dir="auto">{release}</p> : null;
}
