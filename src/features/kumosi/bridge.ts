import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
export type NearbyMode = "host" | "scan" | "auto";
export type NearbyEvent = { kind: 'found' | 'token' | 'state' | 'error'; id?: string; token?: string; state?: string; runId?: string };
export interface KumosiBridge {
  appInfo(): Promise<{ name: string; version: string; build: string }>;
  start(options: { mode: NearbyMode; token?: string; runId?: string }): Promise<void>;
  connect(options: { id: string }): Promise<void>;
  stop(): Promise<void>;
  addListener(name: 'nearby', listener: (event: NearbyEvent) => void): Promise<PluginListenerHandle>;
}
export const kumosi = registerPlugin<KumosiBridge>('KosololaKumosi');
// This pilot must never activate automatically against the production backend.
export const automaticKumosiEnabled = () => import.meta.env.VITE_KUMOSI_PILOT === '1'
  && import.meta.env.VITE_SUPABASE_URL === 'https://' + 'dvagmwmmuvheexhgtbys' + '.supabase.co';
export const hasKumosi = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('KosololaKumosi');
export const validToken = (value: unknown): value is string => typeof value === 'string' && value.length === 36 && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
export function tokenFromLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const token = url.searchParams.get('card');
    return url.origin === 'https://www.kosolola.com' && url.pathname === '/papos-app/profile' && validToken(token) ? token : null;
  } catch { return null; }
}

