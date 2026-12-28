import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { callKitSupported, enableCallKit, disableCallKit, wantsCallKit, safeCallId } from './callkit';
import { PushNotifications } from '@capacitor/push-notifications';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { androidFcm, disableNativePush, enableNativePush, isNativePush, nativeApi, nativePushBrand, registerNativePush, repairNativePush, validCallAlert, wantsNativePush } from './client';

export function NativePushRuntime() {
  const { user } = useAuth();
  const navigate = useNavigate();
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
    void keep(PushNotifications.addListener('pushNotificationActionPerformed', action => {
      const data = action.notification.data;
      alert(data);
      // The push does not grant access to a conversation; check authenticated membership
      // and the referenced message under RLS before navigation.
      if (nativePushBrand !== 'KOSOLOLA' || data?.type !== 'new-message' || !safeCallId(data.messageId) || !safeCallId(data.conversationId)) return;
      void (async () => {
        const member = await supabase.from('conversation_participants').select('id').eq('conversation_id', data.conversationId).eq('user_id',user.id).maybeSingle();
        if (disposed || !member.data) return;
        const msg = await supabase.from('messages').select('id').eq('id',data.messageId).eq('conversation_id',data.conversationId).eq('is_deleted',false).maybeSingle();
        if (!disposed && msg.data) navigate('/chat/' + data.conversationId);
      })().catch(() => {});
    })).catch(() => {});
    const refresh = () => {
      if (document.visibilityState === 'visible' && wantsNativePush(user.id)) {
        void PushNotifications.checkPermissions().then(p => {
          if (!disposed && p.receive === 'granted' && wantsNativePush(user.id)) return registerNativePush(user.id);
        }).catch(() => {});
      }
    };
    if (androidFcm) {
      // Capacitor signals changes to FCM registration tokens while the app is active.
      // Refresh only on changes. Calling register() on every callback would loop.
      let previous = '';
      void keep(PushNotifications.addListener('registration', ({value}) => {
        if (disposed || previous === value) return;
        previous = value;
        if (wantsNativePush(user.id)) void registerNativePush(user.id).catch(() => {});
      })).catch(() => {});
    }
    const repair = () => {
      if (!disposed && document.visibilityState === 'visible') void repairNativePush(user.id).catch(() => {});
    };
    const timer = nativePushBrand === 'KOSOLOLA' ? window.setInterval(repair, 60000) : undefined;
    window.addEventListener('online', repair);
    refresh(); document.addEventListener('visibilitychange', refresh);
    return () => { disposed = true; window.clearInterval(timer); window.removeEventListener("online", repair); document.removeEventListener('visibilitychange', refresh); handles.forEach(h => void h.remove()); };
  }, [user?.id, navigate]);
  return null;
}
export function NativePushSettings() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [messages,setMessages] = useState(false);
  const [callKit,setCallKit] = useState(false);
  const [voipRegistered,setVoipRegistered] = useState(false);
  const isKosolola = nativePushBrand === 'KOSOLOLA';
  useEffect(() => {
    let alive = true;
    setEnabled(false); setMessages(false); setCallKit(!!user && wantsCallKit(user.id)); setVoipRegistered(false); setError('');
    if (user && isNativePush()) void Promise.all([PushNotifications.checkPermissions(), nativeApi({ action: 'status' })])
      .then(([p, s]) => { if (alive) {setEnabled(p.receive === 'granted' && s.enabled && wantsNativePush(user.id));setMessages(s.messages===true);setVoipRegistered(s.voip===true);} })
      .catch(() => {});
    return () => { alive = false; };
  }, [user?.id]);
  if (!user || !isNativePush()) return null;
  return <section className="space-y-2 rounded-xl border p-3">
    <h3>{androidFcm ? 'Notificações neste Android' : isKosolola ? 'Notificações neste iPhone' : 'Alertas de chamadas neste iPhone'}</h3>
    <p className="text-sm">{androidFcm ? 'Autorize as notificações no ecrã bloqueado. Toque no aviso e abra a KOSOLOLA para atender.' : 'Activa os alertas para este iPhone. Sem CallKit, o atendimento é feito dentro da aplicação.'}</p>
    <Button disabled={busy} onClick={async () => {
      setBusy(true); setError('');
      try {
        if (enabled) {await disableNativePush();setMessages(false);setCallKit(false);setVoipRegistered(false);} else await enableNativePush(user.id);
        setEnabled(!enabled);
      } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível activar os alertas.'); }
      finally { setBusy(false); }
    }}>{busy ? 'A guardar…' : enabled ? 'Desactivar alertas' : 'Activar alertas'}</Button>
    {isKosolola && enabled && <>
      <p className="text-sm">As mensagens são notificadas sem mostrar o texto privado no ecrã bloqueado.</p>
      <Button variant="outline" disabled={busy} onClick={async () => {
        setBusy(true);setError('');
        try {await nativeApi({action:'message-preference',enabled:!messages,expectedUserId:user.id});setMessages(!messages);}
        catch(e){setError(e instanceof Error?e.message:'Não foi possível actualizar.');}
        finally{setBusy(false);}
      }}>{messages ? 'Desactivar notificações de mensagens' : 'Activar notificações de mensagens'}</Button>
    </>}
    {enabled && callKitSupported() && <>
        <p className="text-sm">CallKit (piloto): apresenta chamadas no ecrã nativo do iPhone. Pode ser necessário desbloquear e abrir a aplicação para ligar o áudio.</p>
        <Button variant="outline" disabled={busy} onClick={async ()=>{
          setBusy(true);setError('');
          try {if(callKit){await disableCallKit(user.id);setVoipRegistered(false);}else await enableCallKit(user.id);setCallKit(!callKit);}
          catch(e){setError(e instanceof Error?e.message:'Não foi possível actualizar.');}
          finally{setBusy(false);}
        }}>{callKit ? 'Desactivar CallKit' : 'Activar CallKit (piloto)'}</Button>
        {callKit && <p className="text-xs">{voipRegistered ? 'Registo VoIP confirmado pelo servidor.' : 'A aguardar registo VoIP. Volta às definições para verificar.'}</p>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
