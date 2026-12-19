import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hasActiveCall } from '@/lib/call-update-guard';
import { watchWebRelease } from '@/lib/ota';

export function WebUpdate() {
  const { t } = useTranslation();
  const [available, setAvailable] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => watchWebRelease(import.meta.env.APP_BUILD_ID, () => setAvailable(true)), []);
  useEffect(() => {
    if (!available) return;
    const refresh = () => setVisible(!hasActiveCall() && navigator.onLine && !document.hidden);
    refresh();
    const timer = setInterval(refresh, 1500);
    return () => clearInterval(timer);
  }, [available]);
  if (!visible) return null;
  return (
    <aside role="status" className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+12px)] z-[100] mx-auto max-w-sm rounded-2xl border bg-background p-4 text-sm text-foreground shadow-lg">
      <strong>{t('ota.title')}</strong>
      <p className="mt-1">{t('ota.hint')}</p>
      <div className="mt-2 flex justify-end gap-2">
        <button className="min-h-11 px-3" onClick={() => { setAvailable(false); setVisible(false); }}>{t('ota.later')}</button>
        <button className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground" onClick={() => {
          if (!hasActiveCall() && navigator.onLine && !document.hidden) window.location.reload();
        }}>{t('ota.apply')}</button>
      </div>
    </aside>
  );
}
