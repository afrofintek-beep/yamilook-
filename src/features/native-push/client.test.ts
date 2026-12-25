import { beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ invoke: vi.fn(), session: vi.fn(), permissions: vi.fn(), register: vi.fn(), unregister: vi.fn(), remove: vi.fn(), listeners: new Map<string, (data: any) => void>(), add: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'ios', isPluginAvailable: () => true } }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: { checkPermissions: mock.permissions, requestPermissions: mock.permissions, addListener: mock.add, register: mock.register, unregister: mock.unregister, removeAllDeliveredNotifications: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mock.invoke }, auth: { getSession: mock.session } } }));
import { disableNativePush, enableNativePush, validCallAlert, wantsNativePush } from './client';
beforeEach(() => {
 vi.clearAllMocks(); const storage = new Map<string,string>(); vi.stubGlobal('localStorage', { getItem: (k:string) => storage.get(k) ?? null, setItem: (k:string,v:string) => storage.set(k,v), removeItem: (k:string) => storage.delete(k) }); mock.listeners.clear();
 mock.permissions.mockResolvedValue({ receive: 'granted' });
 mock.session.mockResolvedValue({ data: { session: { user: { id: 'alice' }, access_token: 'test-session-token' } } });
 mock.invoke.mockResolvedValue({ data: { ok: true } });
 mock.add.mockImplementation(async (name, cb) => { mock.listeners.set(name, cb); return { remove: mock.remove }; });
 mock.register.mockImplementation(async () => mock.listeners.get('registration')?.({ value: 'A'.repeat(64) }));
});
it('saves consent only after registration and server subscription succeed', async () => {
 await enableNativePush('alice'); expect(wantsNativePush('alice')).toBe(true);
 expect(mock.invoke).toHaveBeenCalledWith('native-call-push', expect.objectContaining({ body: { action: 'subscribe', token: 'a'.repeat(64), expectedUserId: 'alice' }, headers: { Authorization: 'Bearer test-session-token' } }));
 expect(mock.remove).toHaveBeenCalledTimes(2);
});
it('does not register a denied permission', async () => {
 mock.permissions.mockResolvedValue({ receive: 'denied' });
 await expect(enableNativePush('alice')).rejects.toThrow(); expect(mock.register).not.toHaveBeenCalled();
});
it('does not claim enabled if the backend is missing or unavailable', async () => {
 mock.invoke.mockResolvedValue({ error: new Error('unavailable') });
 await expect(enableNativePush('alice')).rejects.toThrow(); expect(wantsNativePush('alice')).toBe(false);
});
it('ignores a token obtained after the user changed', async () => {
 mock.session.mockResolvedValue({ data: { session: { user: { id: 'bob' } } } });
 await expect(enableNativePush('alice')).rejects.toThrow('Sessão alterada'); expect(mock.invoke).not.toHaveBeenCalled();
});
it('unregisters locally even if server removal fails', async () => {
 await enableNativePush('alice'); mock.invoke.mockResolvedValue({ error: new Error('offline') });
 await disableNativePush(); expect(mock.unregister).toHaveBeenCalled(); expect(wantsNativePush('alice')).toBe(false);
});
it('fails registration errors and removes listeners', async () => {
 mock.register.mockImplementation(async () => mock.listeners.get('registrationError')?.({}));
 await expect(enableNativePush('alice')).rejects.toThrow(); expect(mock.remove).toHaveBeenCalledTimes(2);
});
it('rejects malformed, expired and excessive-lifetime notification data', () => {
 const data = { type: 'incoming-call', callId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', expiresAt: Date.now() + 10000 };
 expect(validCallAlert(data)).toBe(true);
 for (const d of [null, {}, { ...data, callId: 'https://evil.test' }, { ...data, expiresAt: Date.now()-1 }, { ...data, expiresAt: Date.now()+100000 }]) expect(validCallAlert(d)).toBe(false);
});

it('does not mark a new account enabled after a late subscription response', async () => {
 mock.invoke.mockImplementation(async () => { mock.session.mockResolvedValue({ data: { session: { user: { id: 'bob' } } } }); return { data: { ok: true } }; });
 await expect(enableNativePush('alice')).rejects.toThrow('Sessão alterada'); expect(wantsNativePush('alice')).toBe(false);
});

it('uses separate KOSOLOLA actions and storage for an independent native build', async () => {
 vi.stubEnv('VITE_KOSOLOLA_IOS', 'true');
 vi.resetModules();
 try {
   const native = await import('./client');
   await native.enableNativePush('alice');
   expect(native.nativePushBrand).toBe('KOSOLOLA');
   expect(native.wantsNativePush('alice')).toBe(true);
   expect(localStorage.getItem('yamilook-native-push-owner')).toBeNull();
   expect(mock.invoke).toHaveBeenCalledWith('native-call-push', expect.objectContaining({ body: {action:'kosolola-subscribe',token:'a'.repeat(64),expectedUserId:'alice'} }));
   await native.disableNativePush();
   expect(mock.invoke).toHaveBeenCalledWith('native-call-push', expect.objectContaining({ body: {action:'kosolola-remove'} }));
 } finally { vi.unstubAllEnvs(); vi.resetModules(); }
});

it('repairs a lost KOSOLOLA subscription and refreshes VoIP only for the opted-in owner', async () => {
 vi.stubEnv('VITE_KOSOLOLA_IOS','true');
 vi.resetModules();
 const resync = vi.fn();
 window.addEventListener('kosolola:push-registered',resync);
 try {
   const native = await import('./client');
   await native.repairNativePush('alice');
   expect(mock.invoke).not.toHaveBeenCalled();
   localStorage.setItem('kosolola-native-push-owner','alice');
   mock.invoke.mockResolvedValueOnce({data:{configured:true,enabled:false}});
   await native.repairNativePush('alice');
   expect(mock.register).toHaveBeenCalledOnce();
   expect(resync).toHaveBeenCalledOnce();
   mock.invoke.mockResolvedValueOnce({data:{configured:true,enabled:true,voip:false}});
   await native.repairNativePush('alice');
   expect(resync).toHaveBeenCalledTimes(2);
   await native.repairNativePush('bob');
   mock.permissions.mockResolvedValueOnce({receive:'denied'});
   await native.repairNativePush('alice');
   expect(mock.register).toHaveBeenCalledOnce();
   expect(mock.invoke).toHaveBeenCalledTimes(3);
 } finally { window.removeEventListener('kosolola:push-registered',resync); vi.unstubAllEnvs(); vi.resetModules(); }
});
