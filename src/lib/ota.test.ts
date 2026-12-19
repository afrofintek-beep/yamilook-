import { afterEach, expect, it, vi } from 'vitest';
import { differentRelease, watchWebRelease } from './ota';

const current = '123456abcdef';
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('accepts a different commit including a rollback but never a URL or dev build', () => {
  expect(differentRelease(current, '000000000000')).toBe(true);
  for (const id of [current, null, [], 'development', 'https://example.com', '123456abcdef00']) {
    expect(differentRelease(current, id)).toBe(false);
  }
  expect(differentRelease('development', current)).toBe(false);
});

it('only prompts after the initial worker has been replaced', async () => {
  const notify = vi.fn();
  const sw = Object.assign(new EventTarget(), {
    controller: null as object | null, register: vi.fn().mockResolvedValue({ update: vi.fn() }),
  });
  vi.stubGlobal('navigator', { serviceWorker: sw, onLine: true });
  const stop = watchWebRelease(current, notify);
  sw.controller = {};
  sw.dispatchEvent(new Event('controllerchange'));
  expect(notify).not.toHaveBeenCalled();
  sw.controller = {};
  sw.dispatchEvent(new Event('controllerchange'));
  expect(notify).toHaveBeenCalledOnce();
  stop();
  sw.dispatchEvent(new Event('controllerchange'));
  expect(notify).toHaveBeenCalledOnce();
});

it('checks the same origin on reconnect without a worker and throttles repeated events', async () => {
  const notify = vi.fn();
  const nav = { onLine: false };
  vi.stubGlobal('navigator', nav);
  const fetch = vi.fn().mockResolvedValue(Response.json({ id: 'aaaaaaaaaaaa' }));
  vi.stubGlobal('fetch', fetch);
  const stop = watchWebRelease(current, notify);
  expect(fetch).not.toHaveBeenCalled();
  nav.onLine = true;
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(notify).toHaveBeenCalledOnce());
  window.dispatchEvent(new Event('online'));
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith('/web-release.json', expect.objectContaining({ cache: 'no-store', redirect: 'error', credentials: 'omit' }));
  stop();
});
