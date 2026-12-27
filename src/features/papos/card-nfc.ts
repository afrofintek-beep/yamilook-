import { Capacitor, registerPlugin } from '@capacitor/core';
interface NFCBridge {
  available(): Promise<{ available: boolean }>;
  write(options: { url: string }): Promise<{ verified: boolean }>;
  cancel(): Promise<void>;
}
export const nativeCardNFC = registerPlugin<NFCBridge>('KosololaNFC');
export async function hasNativeCardNFC() {
  if (!['ios', 'android'].includes(Capacitor.getPlatform()) || !Capacitor.isPluginAvailable('KosololaNFC')) return false;
  try { return (await nativeCardNFC.available()).available; } catch { return false; }
}
export function cardUrl(id: string) {
  return id.length === 36 && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
    ? 'https://www.kosolola.com/papos-app/profile?card=' + id : '';
}
