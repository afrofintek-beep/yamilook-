import { useEffect, useRef, useState } from 'react';
import { uiText } from '@/i18n/ui-copy';

export function AudioInterruption({ stream, muted, recover, report, autoRecover = false }: {
  autoRecover?: boolean;
  stream: MediaStream | null; muted: boolean; recover: () => Promise<void>; report?: (value: boolean) => void;
}) {
  const [interrupted, setInterrupted] = useState(false);
  const [failed, setFailed] = useState(false);
  const actions = useRef({ recover, report });
  actions.current = { recover, report };
  const recovering = useRef(false);
  const retry = async () => {
    if (recovering.current) return;
    recovering.current = true;
    try { await actions.current.recover(); setFailed(false); }
    catch { setFailed(true); }
    finally { recovering.current = false; }
  };
  useEffect(() => {
    actions.current.report?.(interrupted);
    if (!interrupted) setFailed(false);
  }, [interrupted]);
  const track = stream?.getAudioTracks()[0];
  const lastRepair = useRef(-Infinity);
  useEffect(() => {
    let timer: number | undefined;
    let pending = false;
    const blocked = () => !!track && !muted && (track.muted || track.readyState === 'ended');
    const check = () => {
      if (!blocked()) {
        window.clearTimeout(timer);
        pending = false;
        setInterrupted(false);
        return;
      }
      if (!autoRecover) { setInterrupted(true); return; }
      if (pending || document.hidden) return;
      pending = true;
      // Let iOS finish routing audio before replacing the microphone.
      timer = window.setTimeout(() => {
        if (document.hidden) { pending = false; return; }
        if (!blocked()) { check(); return; }
        // Bound automatic restarts even when each restart creates a muted track.
        if (!recovering.current && Date.now() - lastRepair.current >= 10000) {
          lastRepair.current = Date.now();
          void retry();
        }
        timer = window.setTimeout(() => {
          if (blocked()) setInterrupted(true);
          else check();
        }, 1500);
      }, 1500);
    };
    const resume = () => {
      if (document.hidden || !blocked()) { check(); return; }
      if (!autoRecover) void retry();
      else {
        window.clearTimeout(timer);
        pending = false;
        check();
      }
    };
    check();
    track?.addEventListener('mute', check);
    track?.addEventListener('unmute', check);
    track?.addEventListener('ended', check);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    return () => {
      track?.removeEventListener('mute', check);
      track?.removeEventListener('unmute', check);
      track?.removeEventListener('ended', check);
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
    };
  }, [track, muted, autoRecover]);
  if (!interrupted) return null;
  return <button className="fixed top-24 left-3 z-[100] rounded-xl border bg-background p-3" onClick={retry}>{failed ? uiText("Microfone indisponível. Tentar novamente") : uiText("Áudio interrompido · Retomar chamada")}</button>;
}
