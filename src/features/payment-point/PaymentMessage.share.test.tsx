// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { PaymentMessage, paymentIdFromMessage } from './PaymentMessage';
import { orderLink, paymentAction } from './api';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'buyer' } }) }));
vi.mock('./WalletAccess', () => ({ WalletAccessGate: ({ children }: { children: unknown }) => children }));
vi.mock('./receive-labels', () => ({ useReceiveLabels: () => ({ testRequest: 'TESTE', view: 'Ver' }) }));
vi.mock('./api', async importOriginal => ({
  ...await importOriginal<typeof import('./api')>(), paymentAction: vi.fn(),
}));
const id = '11111111-1122-4433-8888-111111111111';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function open(status: string) {
  vi.mocked(paymentAction).mockResolvedValue({ id, status, amount: 500, seller_id: 'seller', expires_at: '2099-01-01T00:00:00Z' });
  const onDecline = vi.fn().mockResolvedValue(true);
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}>
    <PaymentMessage id={id} content="" onDecline={onDecline} />
  </QueryClientProvider></MemoryRouter>);
  return onDecline;
}
it('recognises receipt links and rejects foreign destinations', () => {
  const prefix = 'Comprovativo de pagamento · TESTE\nVer comprovativo: ';
  expect(paymentIdFromMessage(prefix + orderLink(id))).toBe(id);
  expect(paymentIdFromMessage(prefix + 'https://invalid.example/payment-point/' + id)).toBeNull();
});
it('shows the receipt instead of offering payment again', async () => {
  open('paid');
  expect((await screen.findByText('Ver comprovativo')).getAttribute('href')).toBe('/payment-point/' + id);
  expect(screen.queryByText('Pagar agora')).toBeNull();
});
it('declines by reply only', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const reply = open('pending');
  fireEvent.click(await screen.findByText('Recusar'));
  await waitFor(() => expect(reply).toHaveBeenCalledTimes(1));
  expect(vi.mocked(paymentAction).mock.calls.every(([action]) => action === 'view')).toBe(true);
});
