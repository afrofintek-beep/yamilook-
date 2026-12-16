import { useLayoutEffect } from 'react';

/** Track the visible keyboard viewport without resizing the UI during pinch zoom. */
export function usePaposViewport() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let frame = 0;
    let restoring = false;
    const update = () => {
      if (viewport && Math.abs(viewport.scale - 1) > 0.01) return;
      const height = restoring ? window.innerHeight : viewport?.height ?? window.innerHeight;
      const top = restoring ? 0 : viewport?.offsetTop ?? 0;
      root.style.setProperty('--kosolola-height', `${height}px`);
      root.style.setProperty('--kosolola-top', `${top}px`);
      root.style.setProperty('--kosolola-bottom', `${Math.max(0, window.innerHeight - height - top)}px`);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    // WebKit can retain the keyboard viewport after dismissal or BFCache restore.
    let timer = 0;
    const restore = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (document.activeElement?.matches('input, textarea, [contenteditable=true]')) return;
        if (!viewport || window.innerHeight - viewport.height < 100) return;
        restoring = true;
        update();
        restoring = false;
      }, 450);
    };
    document.addEventListener('focusout', restore);
    window.addEventListener('pageshow', restore);
    update();
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      document.removeEventListener('focusout', restore);
      window.removeEventListener('pageshow', restore);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      ['height', 'top', 'bottom'].forEach(key => root.style.removeProperty(`--kosolola-${key}`));
    };
  }, []);
}
