import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ listener: null as any, contacts: [] as any[], incoming: [] as any[], accept: vi.fn(), refresh: vi.fn(), refreshRequests: vi.fn() }));
vi.mock('./bridge', async importOriginal => ({ ...(await importOriginal<any>()), hasKumosi: () => true, kumosi: { start: vi.fn(async (options: any) => { mock.listener({kind:"state",state:"ready",runId:options.runId}); }), stop: vi.fn().mockResolvedValue(undefined), connect: vi.fn().mockResolvedValue(undefined), addListener: async (_: string, cb: any) => { mock.listener = cb; return { remove: vi.fn() }; } } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'alice' } }) }));
vi.mock('@/hooks/useContacts', () => ({ useContacts: () => ({ contacts: mock.contacts, friendRequests: mock.incoming, acceptFriendRequest: mock.accept, rejectFriendRequest: vi.fn(), refresh: mock.refresh, refreshRequests: mock.refreshRequests }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: async () => ({ data: [{ token: '11111111-1111-4111-8111-111111111111', state: 'active', variant: 'personal' }], error: null }), from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({data:{status:'pending'},error:null}) }), maybeSingle: async () => ({ data: { id: 'bob', username: 'bob', display_name: 'Bruno' }, error: null }) }) }) }) } }));
vi.mock('./Access', () => ({ AccessGate: ({ children }: any) => children, exchange: async (op: string) => op === 'resolve' ? 'bob' : 'ok' }));
import Kumosi from './Kumosi';
import { KumosiSymbol } from './KumosiSymbol';

const ui = () => <MemoryRouter><Kumosi /></MemoryRouter>;
const scene = () => document.querySelector('.kumosi-scene')?.getAttribute('data-scene') ?? null;
beforeEach(() => { vi.clearAllMocks(); mock.contacts = []; mock.incoming = []; mock.accept.mockResolvedValue({ error: null }); });
afterEach(() => vi.useRealTimers());
async function findBruno() {
  const view = render(ui()); await screen.findByRole('option', { name: 'Pessoal' });
  expect(scene()).toBeNull();
  fireEvent.click(screen.getByText('Procurar por perto')); await waitFor(() => expect(scene()).toBe('searching'));
  act(() => mock.listener({ kind: 'found', id: 'device' }));
  expect(document.querySelectorAll('.kumosi-spot')).toHaveLength(1);
  fireEvent.click(await screen.findByText('Ver cartão 1'));
  act(() => mock.listener({ kind: 'token', token: '22222222-2222-4222-8222-222222222222' }));
  await screen.findByText('Bruno');
  return view;
}
it('shows the union only after the other person has really accepted', async () => {
  const view = await findBruno();
  expect(scene()).toBeNull(); expect(document.querySelector('.kumosi-arrive .afro-card')).not.toBeNull();
  vi.useFakeTimers();
  await act(async () => { fireEvent.click(screen.getByText('Confirmar e pedir contacto')); });
  expect(scene()).toBe('sent');
  await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
  expect(mock.refresh).toHaveBeenCalledTimes(2); expect(scene()).toBe('sent');
  mock.contacts = [{ contact_user_id: 'bob' }]; await act(async () => { view.rerender(ui()); });
  expect(scene()).toBe('connected'); expect(screen.getByRole('status').textContent).toBe('Contacto aceite.');
  await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
  expect(mock.refresh).toHaveBeenCalledTimes(2);
});
it('does not celebrate somebody who already was a contact', async () => {
  mock.contacts = [{ contact_user_id: 'bob' }]; await findBruno(); expect(scene()).toBeNull();
});
it('plays the union for the receiver only when acceptance succeeds', async () => {
  mock.incoming = [{ id: 'r', receiver_id: 'alice', sender_id: 'bob', status: 'pending', sender_profile: { display_name: 'Bruno', username: 'bob' } }];
  mock.accept.mockResolvedValueOnce({ error: new Error('offline') });
  render(ui()); fireEvent.click(await screen.findByText('Aceitar contacto'));
  await screen.findByText('Operação não confirmada. Consulte os pedidos de contacto.'); expect(scene()).toBeNull();
  fireEvent.click(screen.getByText('Aceitar contacto')); await waitFor(() => expect(scene()).toBe('connected'));
  fireEvent.click(screen.getByText('Procurar por perto')); await waitFor(() => expect(scene()).toBe('searching'));
});
it('stands still under reduced motion and the compact symbol follows the button colour', () => {
  expect(readFileSync('src/features/kumosi/kumosi-scene.css', 'utf8')).toMatch(/prefers-reduced-motion:reduce\)\{\s*\.kumosi-scene \*[^}]*animation:none!important/);
  const { container } = render(<KumosiSymbol compact />);
  expect(container.querySelector('img')).toBeNull(); expect(container.querySelector('[fill=currentColor]')).not.toBeNull();
});

const pending = (sender_id: string, receiver_id: string) =>
  ({ id: 'request', status: 'pending', sender_id, receiver_id, sender_profile: { username: sender_id } });

it('restores an outgoing request on reopening and observes acceptance', async () => {
  mock.incoming = [pending('alice', 'bob')];
  const view = await findBruno();
  expect(screen.queryByText('Confirmar e pedir contacto')).toBeNull();
  expect(scene()).toBe('sent');
  mock.incoming = [];
  mock.contacts = [{ contact_user_id: 'bob' }];
  view.rerender(ui());
  expect(scene()).toBe('connected');
});

it('offers one explicit decision on the selected card even with crossed requests', async () => {
  mock.incoming = [pending('bob', 'alice'), pending('alice', 'bob')];
  await findBruno();
  expect(screen.queryByText('Confirmar e pedir contacto')).toBeNull();
  expect(mock.accept).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Aceitar contacto'));
  await waitFor(() => expect(scene()).toBe('connected'));
  expect(mock.accept).toHaveBeenCalledWith('request');
});

it('does not mistake another user’s request for the selected peer', async () => {
  mock.incoming = [pending('alice', 'carol')];
  await findBruno();
  expect(screen.getByText('Confirmar e pedir contacto')).toBeTruthy();
});

it('refreshes incoming requests even without a running scanner', async () => {
  vi.useFakeTimers();
  const view = render(ui());
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(mock.refreshRequests).toHaveBeenCalled();
  view.unmount();
  mock.refreshRequests.mockClear();
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(mock.refreshRequests).not.toHaveBeenCalled();
});
