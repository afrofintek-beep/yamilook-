// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Juntos } from './Juntos';

const rpc = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ data: { groups: [], bills: [] }, error: null }),
);
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('@/hooks/useContacts', () => ({
  useContacts: () => ({
    contacts: [
      { contact_user_id: 'b', nickname: 'Ana' },
      { contact_user_id: 'c', nickname: 'José', is_blocked: true },
    ],
  }),
}));
vi.mock('@/components/ui/button', () => ({ Button: 'button' }));
vi.mock('@/components/ui/input', () => ({ Input: 'input' }));
it('previews 30 000 Kz before creating any requests', async () => {
  const client = new QueryClient();
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <Juntos actor="a" />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  try {
    fireEvent.change(await screen.findByLabelText('Nome da despesa'), { target: { value: 'Compras' } });
    fireEvent.change(screen.getByLabelText('Total em Kz'), { target: { value: '30000' } });
    expect(screen.queryByText('José')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ana' }));
    fireEvent.click(screen.getByText('Conferir divisão'));
    const confirm = await screen.findByText('Criar 1 pedido(s) de teste');
    expect(rpc.mock.calls.every(([, args]) => args.p_action === 'list')).toBe(true);
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('massa_juntos_test', {
        p_action: 'bill',
        p_data: expect.objectContaining({
          actor: 'a',
          total: 3000000,
          parts: [
            { id: 'a', amount: 1500000 },
            { id: 'b', amount: 1500000 },
          ],
        }),
      }),
    );
  } finally {
    cleanup();
    client.clear();
  }
});
