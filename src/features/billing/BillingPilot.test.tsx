import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { changeAppLanguage } from '@/i18n';
import { uiText } from '@/i18n/ui-copy';
import BillingPilot from './BillingPilot';

const { from, rpc } = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn().mockResolvedValue({ error: null }),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from, rpc } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'billing-test' } }) }));

afterEach(async () => {
  cleanup();
  await changeAppLanguage('pt');
  vi.clearAllMocks();
});

it('keeps form data and backend payment method values when the billing language changes', async () => {
  from.mockImplementation((table: string) => {
    const data = table === 'billing_pilot_sales' ? [{
      id: 'sale-test', description: 'Serviço fictício', business: 'Loja de teste', customer: 'Cliente teste',
      nif: 'AO12345678', total: 1000, billing_pilot_receipts: [],
    }] : [];
    return { select: () => Object.assign(Promise.resolve({ data }), { order: async () => ({ data }) }) };
  });
  await changeAppLanguage('pt');
  const client = new QueryClient();
  try {
    render(<MemoryRouter><QueryClientProvider client={client}><BillingPilot /></QueryClientProvider></MemoryRouter>);
    fireEvent.change(await screen.findByLabelText('Meio de pagamento'), { target: { value: 'Transferência' } });
    fireEvent.change(screen.getByLabelText('Valor recebido (Kz)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Nome fiscal do negócio'), { target: { value: 'Negócio piloto' } });
    for (const code of ['fr', 'ar']) {
      await act(async () => { await changeAppLanguage(code); });
      expect(uiText('Meio de pagamento')).not.toBe('Meio de pagamento');
      expect(screen.getByLabelText(uiText('Meio de pagamento'))).toHaveValue('Transferência');
      expect(screen.getByLabelText(uiText('Valor recebido (Kz)'))).toHaveValue(20);
      expect(screen.getByLabelText(uiText('Nome fiscal do negócio'))).toHaveValue('Negócio piloto');
      expect(screen.getByText(uiText('Integrações de teste'))).toBeInTheDocument();
      expect(screen.getByText('Loja de teste · Serviço fictício')).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: uiText('Registar recebimento de teste') }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('billing_pilot_receive', expect.objectContaining({
      p_sale: 'sale-test', p_amount: '20', p_method: 'Transferência',
    })));
  } finally {
    cleanup();
    client.clear();
  }
});
