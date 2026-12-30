import { useSyncExternalStore } from 'react';

const desktopQuery = '(min-width: 1024px)';
function subscribeDesktop(change: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}

export function useMuxiDesktop() {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(desktopQuery).matches, () => false);
}
