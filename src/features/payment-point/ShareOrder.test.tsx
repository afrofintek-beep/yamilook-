// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ShareOrder, shareKind } from './ShareOrder';
import { paymentAction, type PaymentOrder } from './api';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'seller' } }) }));
vi.mock('@/components/ui/button', () => ({ Button: 'button' }));
vi.mock('./api', async importOriginal => ({
  ...await importOriginal<typeof import('./api')>(), paymentAction: vi.fn(),
}));
const order: PaymentOrder = {
  id: '11111111-1122-4433-8888-111111111111', seller_id: 'seller', status: 'pending',
  amount: 2000000, description: 'Teste', expires_at: '2099-01-01T00:00:00Z',
};
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function open() {
  const send = vi.fn().mockResolvedValue(undefined);
  render(<QueryClientProvider client={new QueryClient()}>
    <ShareOrder id={order.id} recipient="Ana" disabled={false} send={send} />
  </QueryClientProvider>);
  return send;
}
it('only the owner may share a live request', () => {
  expect(shareKind(order, 'other')).toBeNull();
  expect(shareKind(order, 'seller', Date.parse(order.expires_at))).toBeNull();
  expect(shareKind({ ...order, status: 'cancelled' }, 'seller')).toBeNull();
});
it('limits paid receipts to participants', () => {
  const paid = { ...order, buyer_id: 'buyer', status: 'paid' };
  expect(shareKind(paid, 'buyer')).toBe('receipt');
  expect(shareKind(paid, 'third')).toBeNull();
});
it('requires confirmation and reuses the original request without charging', async () => {
  vi.mocked(paymentAction).mockResolvedValue(order);
  const send = open();
  const button = await screen.findByText('Enviar pedido');
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(send).toHaveBeenCalledWith(expect.stringContaining('/payment-point/' + order.id), true));
  expect(vi.mocked(paymentAction).mock.calls).toEqual([['view', order.id], ['view', order.id]]);
});
it('does not send if cancelled while choosing a recipient', async () => {
  vi.mocked(paymentAction).mockResolvedValueOnce(order).mockResolvedValueOnce({ ...order, status: 'cancelled' });
  const send = open();
  fireEvent.click(await screen.findByText('Enviar pedido'));
  await screen.findByText(/O pedido mudou/);
  expect(send).not.toHaveBeenCalled();
});
