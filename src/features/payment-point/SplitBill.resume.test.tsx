// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from '@testing-library/react';
import { SplitBill } from './SplitBill';
const send = vi.hoisted(() => vi.fn());
vi.mock('./split-direct', () => ({ deliverSplit: send }));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'owner' } }),
}));
vi.mock('@/hooks/useContacts', () => ({
  useContacts: () => ({
    contacts: [
      { contact_user_id: 'b', nickname: 'Bia' },
      { contact_user_id: 'a', nickname: 'Ana' },
      { contact_user_id: 'c', nickname: 'Ana' },
    ],
  }),
}));
vi.mock('@/components/ui/button', () => ({ Button: 'button' }));
vi.mock('./api', () => ({
  money: String,
  orderLink: vi.fn(),
  paymentAction: vi.fn(),
  parseAmount: Number,
}));
function open(chosen = ['a', 'b'], label = 'Ana') {
  sessionStorage.setItem(
    'massa-split-draft:owner',
    JSON.stringify({
      expires: Date.now() + 100000,
      total: '30',
      chosen,
      parts: [
        { id: 'self', label: 'Eu', amount: 1000, ready: false },
        { id: 'p1', label, amount: 1000, ready: true },
        { id: 'p2', label: 'Bia', amount: 1000, ready: true },
      ],
    }),
  );
  send.mockImplementation(async (_, p) => ({
    ...p,
    status: 'pending',
    expires_at: new Date(Date.now() + 60000).toISOString(),
  }));
  render(<SplitBill />);
}
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  send.mockReset();
  vi.restoreAllMocks();
});
it('uses the selected ID even for equal names and restores sent state', async () => {
  open(['c', 'b']);
  fireEvent.click(screen.getByText('Enviar a Ana'));
  await screen.findByText(/✓ Enviado/);
  expect(send.mock.calls[0][1]).toMatchObject({ recipient: 'c', id: 'p1' });
  expect(send).toHaveBeenCalledOnce();
  cleanup();
  render(<SplitBill />);
  expect(screen.queryByText('Enviar a Ana')).toBeNull();
  expect(screen.getByText('Enviar a Bia')).toBeTruthy();
});
it('requires confirmation, isolates failures and retries only the unsent part', async () => {
  open();
  vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  fireEvent.click(screen.getByText(/Enviar a todos/));
  expect(send).not.toHaveBeenCalled();
  send.mockRejectedValueOnce(Error('offline'));
  fireEvent.click(screen.getByText(/Enviar a todos/));
  await screen.findByText(/1 de 2 enviados/);
  expect(send.mock.calls.map((c) => [c[1].recipient, c[1].id])).toEqual([
    ['a', 'p1'],
    ['b', 'p2'],
  ]);
  fireEvent.click(screen.getByText('Enviar a Ana'));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(3));
  expect(send.mock.calls[2][1].recipient).toBe('a');
});
it('does not guess when a legacy label disagrees with the saved contact', () => {
  open(['a', 'b'], 'Outra pessoa');
  expect(screen.queryByText('Enviar a Outra pessoa')).toBeNull();
  expect(screen.getByText(/Enviar a todos/)).toBeDisabled();
});
