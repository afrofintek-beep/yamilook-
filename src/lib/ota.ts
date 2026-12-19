// Only the current origin can supply web assets. Never take a download URL
// or executable content from the version response.
export function differentRelease(current: string, remote: unknown) {
  const valid = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{12}$/i.test(value);
  return valid(current) && valid(remote) && current !== remote;
}

export function watchWebRelease(current: string, notify: () => void) {
  const sw = navigator.serviceWorker;
  let stopped = false;
  let busy = false;
  let lastCheck = -Infinity;
  let controlled = Boolean(sw?.controller);
  let registration: ServiceWorkerRegistration | undefined;
  const changed = () => {
    if (!sw?.controller) return;
    if (controlled && !stopped) notify();
    controlled = true; // first installation is not an update
  };
  const check = async () => {
    if (stopped || busy || document.hidden || !navigator.onLine || performance.now() - lastCheck < 60000) return;
    busy = true;
    lastCheck = performance.now();
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 10000);
    try {
      if (registration) await registration.update();
      // A controlled PWA must wait for its new cache to finish installing.
      if (sw?.controller || stopped) return;
      const response = await fetch('/web-release.json', {
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: abort.signal,
      });
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;
      const release = await response.json();
      if (!stopped && !sw?.controller && differentRelease(current, release?.id)) notify();
    } catch {
      // Offline or incomplete rollout. Leave the running app untouched.
    } finally {
      clearTimeout(timeout);
      busy = false;
    }
  };
  sw?.addEventListener('controllerchange', changed);
  if (sw) {
    void sw.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(reg => { registration = reg; }).catch(() => {}).finally(check);
  } else void check();
  const timer = setInterval(check, 60 * 60 * 1000);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', check);
  return () => {
    stopped = true;
    clearInterval(timer);
    sw?.removeEventListener('controllerchange', changed);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('online', check);
  };
}
