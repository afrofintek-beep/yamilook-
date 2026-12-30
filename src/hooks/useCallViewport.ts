import { useLayoutEffect, useState, type RefObject } from 'react';

/** Fit the call to the visible viewport without remounting its media. */
export function useCallViewport(rootRef: RefObject<HTMLDivElement>) {
  const [compact, setCompact] = useState(false);

  useLayoutEffect(() => {
    const visual = window.visualViewport;
    // Contain iOS edge bounce only for the lifetime of the full-screen call.
    const page = document.documentElement;
    const previousOverscroll = page.style.overscrollBehaviorX;
    page.style.overscrollBehaviorX = 'none';
    let baseline = window.innerHeight;
    let lastWidth = window.innerWidth;
    const fit = () => {
      // Pinch zoom is not a keyboard transition.
      if (visual && Math.abs(visual.scale - 1) > 0.01) return;
      const height = visual?.height ?? window.innerHeight;
      const width = window.innerWidth;
      if (Math.abs(width - lastWidth) > 80) baseline = window.innerHeight;
      lastWidth = width;
      baseline = Math.max(baseline, window.innerHeight, height);
      const root = rootRef.current;
      if (!root) return;
      // The desktop shell already bounds the call. Percentages follow mode
      // changes even when the browser viewport itself does not resize.
      if (root.closest('.muxi-content') && !root.matches(':fullscreen')) {
        Object.assign(root.style, { width: '100%', height: '100%', left: '0px', right: 'auto', top: '0px' });
        setCompact(false);
        return;
      }
      // Keep the whole call aligned when WebKit pans the visual viewport.
      root.style.width = `${visual?.width || width}px`;
      root.style.left = `${visual?.offsetLeft ?? 0}px`;
      root.style.right = 'auto';
      root.style.overscrollBehaviorX = 'none';
      root.style.touchAction = 'pan-y pinch-zoom';
      root.style.height = `${height}px`;
      root.style.top = `${visual?.offsetTop ?? 0}px`;
      const focused = document.activeElement;
      const editing = focused instanceof HTMLTextAreaElement && root.contains(focused);
      setCompact(width <= 900 && (baseline - height > 120 || (editing && height < 600)));
    };
    fit();
    visual?.addEventListener('resize', fit);
    visual?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    document.addEventListener('focusin', fit);
    document.addEventListener('focusout', fit);
    return () => {
      page.style.overscrollBehaviorX = previousOverscroll;
      visual?.removeEventListener('resize', fit);
      visual?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
      document.removeEventListener('focusin', fit);
      document.removeEventListener('focusout', fit);
    };
  }, [rootRef]);

  return compact;
}
