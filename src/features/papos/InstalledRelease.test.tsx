import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { InstalledRelease } from './InstalledRelease';
const stub = vi.hoisted(() => ({ native: true, appInfo: vi.fn() }));
vi.mock('@/features/kumosi/bridge', () => ({ hasKumosi: () => stub.native, kumosi: stub }));
it('shows the installed name, version and build returned by the phone', async () => {
  stub.native = true;
  stub.appInfo.mockResolvedValue({name:'KUMOSI Piloto',version:'1.0',build:'42'});
  render(<InstalledRelease />);
  expect(await screen.findByText('KUMOSI Piloto · 1.0 (42)')).toBeTruthy();
});
it('does not invent a native version in the browser', () => {
  stub.native = false;
  stub.appInfo.mockClear();
  expect(render(<InstalledRelease />).container.textContent).toBe('');
  expect(stub.appInfo).not.toHaveBeenCalled();
});
