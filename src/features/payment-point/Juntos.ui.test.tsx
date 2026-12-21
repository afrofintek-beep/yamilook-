// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Juntos } from './JuntosWallet';
import { changeAppLanguage } from '@/i18n';
import { uiText } from '@/i18n/ui-copy';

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
    fireEvent.change(await screen.findByLabelText('Nome da despesa'), {
      target: { value: 'Compras' },
    });
    fireEvent.change(screen.getByLabelText('Total em Kz'), {
      target: { value: '30000' },
    });
    expect(screen.queryByText('José')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ana' }));
    fireEvent.click(screen.getByText('Conferir divisão'));
    const confirm = await screen.findByText('Criar 1 pedido(s) de teste');
    expect(rpc.mock.calls.every(([, args]) => args.p_action === 'list')).toBe(
      true,
    );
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
it('hands a guided expense to the normal review without creating a request', async () => {
  const client = new QueryClient();
  rpc.mockClear();
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <Juntos actor="a" />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  try {
    fireEvent.click(await screen.findByText('Conversar com o JUNTOS'));
    for (const value of ['30.000 Kz', 'Jantar', 'Ana']) {
      fireEvent.change(screen.getByLabelText('Instrução por voz ou texto'), {
        target: { value },
      });
      fireEvent.click(screen.getByText('Responder por texto'));
    }
    fireEvent.click(screen.getByText('Rever divisão'));
    expect(await screen.findByText('Criar 1 pedido(s) de teste')).toBeVisible();
    expect(screen.getAllByText('15.000,00 Kz')).toHaveLength(2);
    expect(rpc.mock.calls.every(([, args]) => args.p_action === 'list')).toBe(
      true,
    );
  } finally {
    cleanup();
    client.clear();
  }
});

it('translates the JUNTOS forms without clearing a draft or changing its saved category', async () => {
  const client = new QueryClient();
  await changeAppLanguage('pt');
  try {
    render(<MemoryRouter><QueryClientProvider client={client}><Juntos actor="translation-test" /></QueryClientProvider></MemoryRouter>);
    const title = await screen.findByLabelText('Nome da despesa');
    fireEvent.change(title, { target: { value: 'Almoço com a Ana' } });
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'À mesa' } });
    for (const code of ['en', 'ar', 'ln', 'zu']) {
      await act(async () => { await changeAppLanguage(code); });
      expect(uiText('Nome da despesa')).not.toBe('Nome da despesa');
      expect(screen.getByLabelText(uiText('Nome da despesa'))).toHaveValue('Almoço com a Ana');
      expect(screen.getByLabelText(uiText('Categoria'))).toHaveValue('À mesa');
      expect(screen.getByRole('button', { name: uiText('Fotografar factura') })).toBeInTheDocument();
    }
  } finally {
    cleanup();
    client.clear();
    await changeAppLanguage('pt');
  }
});
