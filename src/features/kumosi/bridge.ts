import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
export type NearbyEvent = { kind: 'found' | 'token' | 'state' | 'error'; id?: string; token?: string; state?: string };
export interface KumosiBridge {
  start(options: { mode: 'host' | 'scan' | 'auto'; token?: string }): Promise<void>;
  connect(options: { id: string }): Promise<void>;
  stop(): Promise<void>;
  addListener(name: 'nearby', listener: (event: NearbyEvent) => void): Promise<PluginListenerHandle>;
}
export const kumosi = registerPlugin<KumosiBridge>('KosololaKumosi');
export const hasKumosi = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('KosololaKumosi');
export const validToken = (value: unknown): value is string => typeof value === 'string' && value.length === 36 && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
export function tokenFromLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const token = url.searchParams.get('card');
    return url.origin === 'https://www.kosolola.com' && url.pathname === '/papos-app/profile' && validToken(token) ? token : null;
  } catch { return null; }
}
