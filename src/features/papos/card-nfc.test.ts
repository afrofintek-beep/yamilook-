import { beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ platform: 'ios', installed: true, available: vi.fn() }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => mock.platform, isPluginAvailable: () => mock.installed },
  registerPlugin: () => ({ available: mock.available })
}));
import { cardUrl, hasNativeCardNFC } from './card-nfc';
beforeEach(() => { mock.platform = 'ios'; mock.installed = true; mock.available.mockReset(); });
it('reports actual native availability and handles old builds and plugin failures', async () => {
  mock.available.mockResolvedValue({ available: true });
  expect(await hasNativeCardNFC()).toBe(true);
  mock.available.mockResolvedValue({ available: false });
  expect(await hasNativeCardNFC()).toBe(false);
  mock.available.mockRejectedValue(new Error('unavailable'));
  expect(await hasNativeCardNFC()).toBe(false);
  mock.available.mockClear(); mock.installed = false;
  expect(await hasNativeCardNFC()).toBe(false);
  mock.installed = true; mock.platform = 'web';
  expect(await hasNativeCardNFC()).toBe(false);
  expect(mock.available).not.toHaveBeenCalled();
});
it('uses the same real resolver for NFC, sharing and QR and refuses malformed IDs', () => {
  const id = '12345678-1234-4234-8234-123456789abc';
  expect(cardUrl(id)).toBe('https://www.kosolola.com/papos-app/profile?card=' + id);
  for (const value of ['', id + '&redirect=elsewhere', 'javascript:alert(1)', '../profile', id+'\n']) expect(cardUrl(value)).toBe('');
});

it('checks Android NFC capability before exposing the writer', async () => {
  mock.platform = 'android';
  mock.available.mockResolvedValueOnce({ available: true }).mockResolvedValueOnce({ available: false });
  expect(await hasNativeCardNFC()).toBe(true);
  expect(await hasNativeCardNFC()).toBe(false);
  mock.installed = false;
  expect(await hasNativeCardNFC()).toBe(false);
  expect(mock.available).toHaveBeenCalledTimes(2);
});
