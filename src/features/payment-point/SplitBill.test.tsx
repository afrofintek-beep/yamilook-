// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SplitBill } from './SplitBill';
import { paymentAction } from './api';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'split-test-owner' } }),
}));
vi.mock('@/hooks/useContacts', () => ({
  useContacts: () => ({
    contacts: [
      { contact_user_id: '1', nickname: 'Ana' },
      { contact_user_id: '2', nickname: 'Carlos', is_blocked: true },
    ],
  }),
}));
vi.mock('@/components/ui/button', () => ({ Button: 'button' }));
vi.mock('@/components/ui/input', () => ({ Input: 'input' }));
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  paymentAction: vi.fn(),
}));

it('só cria a parte do contacto e reutiliza o identificador ao repetir', async () => {
  const action = vi.mocked(paymentAction);
  action
    .mockResolvedValueOnce({ id: 'merchant' })
    .mockRejectedValueOnce(new Error());
  render(<SplitBill />);
  expect(screen.queryByText('Carlos')).toBeNull();
  fireEvent.change(screen.getByLabelText('Total em Kz'), {
    target: { value: '101,01' },
  });
  fireEvent.click(screen.getByText('Ana'));
  fireEvent.click(screen.getByText('Conferir divisão'));
  expect(action).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Criar pedido de teste'));
  await screen.findByText(/Pedido por confirmar/);
  fireEvent.click(screen.getByText('Criar pedido de teste'));
  await screen.findByText('Copiar pedido');
  expect(
    action.mock.calls.filter((c) => c[0] !== 'overview').map((c) => c[0]),
  ).toEqual(['merchant', 'create', 'merchant', 'create']);
  expect(action.mock.calls[1][2]).toBe(5050);
  expect(action.mock.calls[1][1]).toBeTruthy();
  expect(action.mock.calls[3]).toEqual(action.mock.calls[1]);
});
