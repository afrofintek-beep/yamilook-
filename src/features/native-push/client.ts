import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { supabase } from '@/integrations/supabase/client';

export const androidFcm = import.meta.env.VITE_KOSOLOLA_ANDROID === 'true' &&
  import.meta.env.VITE_KOSOLOLA_FCM === 'true' && Capacitor.getPlatform() === 'android';
const kosolola = androidFcm || import.meta.env.VITE_KOSOLOLA_IOS === 'true';
type AlertBridge = {configure(o:{deviceId?:string;messages:boolean}):Promise<void>};
let bridge: AlertBridge | undefined;
async function configureAndroid(deviceId?: string, messages = false) {
  const {registerPlugin} = await import('@capacitor/core');
  bridge ??= registerPlugin<AlertBridge>('KosololaAlerts');
  await bridge.configure({deviceId, messages});
}
const OWNER = kosolola ? 'kosolola-native-push-owner' : 'yamilook-native-push-owner';
export const nativePushBrand = kosolola ? 'KOSOLOLA' : 'YAMILOOK';
export const isNativePush = () => (androidFcm || Capacitor.getPlatform() === 'ios') && Capacitor.isPluginAvailable('PushNotifications');
export async function nativeApi(body: Record<string, unknown>, accessToken?: string) {
  if (kosolola && ['subscribe', 'status', 'remove', 'message-preference', 'voip-token'].includes(String(body.action))) {
    body = { ...body, action: 'kosolola-' + body.action, ...(androidFcm ? {platform:'android'} : {}) };
  }
  const started = generation;
  const { data, error } = await supabase.functions.invoke('native-call-push', { body, signal: AbortSignal.timeout(12000), ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}) });
  if (error || data?.error) throw new Error(androidFcm ? 'Não foi possível confirmar o registo Firebase. Verifica a ligação e tenta novamente.' : 'Não foi possível ligar os alertas deste iPhone. Tenta novamente.');
  if (androidFcm && body.action === 'kosolola-message-preference') {
    if (started !== generation) throw new Error('Sessão alterada.');
    if (typeof data?.deviceId !== 'string') throw new Error('Registo Android em falta.');
    await configureAndroid(data.deviceId, body.enabled === true);
    if (started !== generation) await configureAndroid();
  }
  return data;
}
export function wantsNativePush(userId: string) { return localStorage.getItem(OWNER) === userId; }
let generation = 0;
let pending: Promise<void> | undefined;
// Serialize registration and invalidate callbacks when logging out or switching account.
export function registerNativePush(userId: string): Promise<void> {
  if (pending) return pending;
  const attempt = generation;
  let finished = false;
  pending = (async () => {
    let success: Awaited<ReturnType<typeof PushNotifications.addListener>> | undefined;
    let failure: typeof success;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const token = await new Promise<string>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('O dispositivo não respondeu ao pedido de notificações. Tenta novamente.')), 12000);
        void (async () => {
          success = await PushNotifications.addListener('registration', value => resolve(androidFcm ? value.value : value.value.toLowerCase()));
          if (finished) { await success.remove(); return; }
          failure = await PushNotifications.addListener('registrationError', () => reject(new Error('O registo de notificações do dispositivo falhou.')));
          if (finished) { await failure.remove(); return; }
          if (attempt !== generation) throw new Error('Sessão alterada.');
          await PushNotifications.register();
        })().catch(reject);
      });
      if (attempt !== generation) return;
      const { data } = await supabase.auth.getSession();
      if (data.session?.user.id !== userId) throw new Error('Sessão alterada. Volta a activar os alertas.');
      const saved = await nativeApi({ action: 'subscribe', token, expectedUserId: userId }, data.session.access_token);
      if (attempt !== generation) return;
      const current = await supabase.auth.getSession();
      if (current.data.session?.user.id !== userId) throw new Error('Sessão alterada.');
      if (attempt !== generation) return;
      if (androidFcm) {
        if (typeof saved?.deviceId !== 'string') throw new Error('Registo Android em falta.');
        await configureAndroid(saved.deviceId, saved.messages === true);
        if (attempt !== generation) { await configureAndroid(); return; }
      }
      localStorage.setItem(OWNER, userId);
      if (kosolola && !androidFcm) window.dispatchEvent(new CustomEvent('kosolola:push-registered', { detail: userId }));
    } finally {
      finished = true;
      clearTimeout(timer);
      await success?.remove(); await failure?.remove();
    }
  })().finally(() => { pending = undefined; });
  return pending;
}
export async function enableNativePush(userId: string) {
  const permission = await PushNotifications.requestPermissions();
  if (permission.receive !== 'granted') throw new Error('Autoriza as notificações da '+nativePushBrand+(androidFcm ? ' nas Definições do Android.' : ' nas Definições do iPhone.'));
  await registerNativePush(userId);
  if (!wantsNativePush(userId)) throw new Error('Os alertas não foram activados. Tenta novamente.');
}
export async function disableNativePush() {
  generation++;
  localStorage.removeItem(OWNER);
  if (androidFcm) await configureAndroid();
  if (Capacitor.isPluginAvailable('KosololaCallKit')) {
    const { disableCallKitLocal } = await import('./callkit');
    await disableCallKitLocal().catch(() => {});
  }
  if (!isNativePush()) return;
  await pending?.catch(() => {});
  if (androidFcm) await nativeApi({ action: 'remove' }).catch(() => {});
  await PushNotifications.unregister();
  await PushNotifications.removeAllDeliveredNotifications();
  if (!androidFcm) await nativeApi({ action: 'remove' }).catch(() => {});
}
export function validCallAlert(data: unknown): boolean {
  const value = data as { type?: string; callId?: string; expiresAt?: number | string } | null;
  const expiry = androidFcm && typeof value?.expiresAt === 'string' ? Number(value.expiresAt) : value?.expiresAt;
  return value?.type === 'incoming-call' && typeof value.callId === 'string' &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.callId) &&
    typeof expiry === 'number' && expiry > Date.now() && expiry <= Date.now() + (androidFcm ? 95000 : 90000);
}

// Recreate a missing subscription only for the account that opted in on this phone.
export async function repairNativePush(userId: string) {
  if (!kosolola || !wantsNativePush(userId)) return;
  const attempt = generation;
  const permission = await PushNotifications.checkPermissions();
  if (permission.receive !== 'granted' || attempt !== generation || !wantsNativePush(userId)) return;
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.id !== userId || attempt !== generation) return;
  const status = await nativeApi({ action: 'status' }, data.session.access_token);
  if (attempt !== generation || !wantsNativePush(userId) || !status.configured) return;
  if (!status.enabled) await registerNativePush(userId);
  else if (!androidFcm && !status.voip) window.dispatchEvent(new CustomEvent('kosolola:push-registered', { detail: userId }));
}
