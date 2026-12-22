import { useEffect, useState } from 'react';
import { PushNotifications } from '@capacitor/push-notifications';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { disableNativePush, enableNativePush, isNativePush, nativeApi, nativePushBrand, registerNativePush, validCallAlert, wantsNativePush } from './client';

export function NativePushRuntime() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user || !isNativePush()) return;
    let disposed = false;
    const handles: { remove: () => Promise<void> }[] = [];
    const keep = async (promise: Promise<{ remove: () => Promise<void> }>) => {
      const h = await promise; if (disposed) await h.remove(); else handles.push(h);
    };
    const alert = (data: unknown) => {
      // Recheck the authenticated ringing-call query. Never navigate, auto-answer
      // or trust a push payload as authorization to join a room.
      if (!disposed && validCallAlert(data)) window.dispatchEvent(new Event('yamilook:native-call-alert'));
    };
    void keep(PushNotifications.addListener('pushNotificationReceived', notice => alert(notice.data))).catch(() => {});
    void keep(PushNotifications.addListener('pushNotificationActionPerformed', action => alert(action.notification.data))).catch(() => {});
    const refresh = () => {
      if (document.visibilityState === 'visible' && wantsNativePush(user.id)) {
        void PushNotifications.checkPermissions().then(p => {
          if (!disposed && p.receive === 'granted') return registerNativePush(user.id);
        }).catch(() => {});
      }
    };
    refresh(); document.addEventListener('visibilitychange', refresh);
    return () => { disposed = true; document.removeEventListener('visibilitychange', refresh); handles.forEach(h => void h.remove()); };
  }, [user?.id]);
  return null;
}
export function NativePushSettings() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setEnabled(false); setError('');
    if (user && isNativePush()) void Promise.all([PushNotifications.checkPermissions(), nativeApi({ action: 'status' })])
      .then(([p, s]) => { if (alive) setEnabled(p.receive === 'granted' && s.enabled && wantsNativePush(user.id)); })
      .catch(() => {});
    return () => { alive = false; };
  }, [user?.id]);
  if (!user || !isNativePush()) return null;
  return <section className="space-y-2 rounded-xl border p-3">
    <h3>Alertas de chamadas neste iPhone</h3>
    <p className="text-sm">Recebe um aviso da chamada e toca nele para abrir a {nativePushBrand}. O atendimento é feito dentro da aplicação.</p>
    <Button disabled={busy} onClick={async () => {
      setBusy(true); setError('');
      try {
        if (enabled) await disableNativePush(); else await enableNativePush(user.id);
        setEnabled(!enabled);
      } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível activar os alertas.'); }
      finally { setBusy(false); }
    }}>{busy ? 'A guardar…' : enabled ? 'Desactivar alertas' : 'Activar alertas'}</Button>
    {error && <p role="alert">{error}</p>}
  </section>;
}
