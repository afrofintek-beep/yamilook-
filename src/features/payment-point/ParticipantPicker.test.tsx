// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { SplitBill } from './SplitBill';
import { rememberParticipants } from './ParticipantPicker';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('@/lib/public-profile-batch', () => ({
  fetchPublicProfilesBatched: async () => ({ data: [] }),
}));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'owner' } }),
}));
vi.mock('@/hooks/useContacts', () => ({
  useContacts: () => ({
    contacts: [
      { contact_user_id: 'ana', nickname: 'Ána', is_favorite: true },
      {
        contact_user_id: 'jose',
        nickname: 'José',
        profile: { username: 'jsilva' },
      },
      { contact_user_id: 'blocked', nickname: 'Blocked', is_blocked: true },
    ],
  }),
}));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.mocked(localStorage.getItem).mockReset();
  vi.mocked(localStorage.setItem).mockReset();
  rpc.mockReset();
});
function start() {
  render(<SplitBill />);
  fireEvent.change(screen.getByLabelText('Total em Kz'), {
    target: { value: '30000' },
  });
}
it('keeps choices across search, favourites and local frequencies, including cent totals', () => {
  const memory = new Map<string, string>();
  vi.mocked(localStorage.getItem).mockImplementation(
    (key) => memory.get(key) ?? null,
  );
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
    memory.set(key, value);
  });
  rememberParticipants('owner', ['jose']);
  start();
  expect(screen.queryByText('Blocked')).toBeNull();
  const input = screen.getByLabelText('Pesquisar participantes');
  fireEvent.change(input, { target: { value: 'ana' } });
  fireEvent.click(screen.getByText('Ána'));
  fireEvent.change(input, { target: { value: '@jsilva' } });
  fireEvent.click(screen.getByText('José'));
  expect(screen.getByText('10.000,00 Kz por pessoa')).toBeVisible();
  fireEvent.change(input, { target: { value: '' } });
  fireEvent.click(screen.getByText('Favoritos'));
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  fireEvent.click(screen.getByText('Frequentes'));
  expect(screen.getByRole('checkbox', { name: /José/ })).toBeChecked();
  fireEvent.click(screen.getByLabelText('Retirar Ána'));
  expect(screen.getByText('15.000,00 Kz por pessoa')).toBeVisible();
  expect(rpc).not.toHaveBeenCalled();
});
it('accepts a new non-contact by invitation, deduplicates a contact and freezes before review', async () => {
  rpc.mockImplementation(async (_name, { p_action, p_data }) => ({
    data: {
      groups: [
        {
          id: p_data.id,
          own: true,
          token: p_action === 'close' ? null : 'invite',
          members: [
            { id: 'ana', name: 'ana' },
            { id: 'guest', name: 'Visitante' },
            { id: 'blocked', name: 'Blocked' },
          ],
        },
      ],
    },
  }));
  start();
  fireEvent.click(screen.getByText('Ána'));
  fireEvent.click(screen.getByText('Convidar por QR'));
  await screen.findByLabelText('Retirar Visitante');
  expect(screen.getByText('3 participantes, incluindo-te')).toBeVisible();
  expect(screen.queryByText('Blocked')).toBeNull();
  fireEvent.click(screen.getByText('Fechar entradas'));
  await waitFor(() =>
    expect(screen.getByText('Conferir divisão')).toBeEnabled(),
  );
  fireEvent.click(screen.getByText('Conferir divisão'));
  expect(screen.getByText('Visitante · 10.000,00 Kz')).toBeVisible();
  expect(
    rpc.mock.calls.every(([, arg]) =>
      ['group', 'list', 'close'].includes(arg.p_action),
    ),
  ).toBe(true);
});
