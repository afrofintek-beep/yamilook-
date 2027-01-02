import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  userId: 'host',
  screenShareAllowed: true,
  room: {
    title: 'Grupo de estudo', space: 'sala', host_id: 'host', livekit_room_name: 'mok-estudo',
    status: 'live', media_enabled: true,
  },
  unread: [] as { conversa_id: string; title: string }[],
  connect: vi.fn(),
  leave: vi.fn(),
  toggleScreenShare: vi.fn(),
  rpc: vi.fn(),
  toast: vi.fn<(_notice: ReactNode) => string>(),
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: fixture.userId } }) }));
vi.mock('@/hooks/useContacts', () => ({
  useContacts: () => ({ loading: false, contacts: [
    { contact_user_id: 'existing', profile: { id: 'existing', display_name: 'Convidado actual' } },
    { contact_user_id: 'new', profile: { id: 'new', display_name: 'Novo contacto' } },
  ] }),
}));
vi.mock('@/i18n/ui-copy', () => ({
  useUiLocale: () => 'pt',
  uiText: (value: string, args: Record<string, string | number> = {}) =>
    value.replace(/\{\{(\w+)\}\}/g, (_, key) => String(args[key])),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        abortSignal: () => builder,
        maybeSingle: async () => ({ data: fixture.room }),
        then: (resolve: (value: unknown) => unknown) => resolve({
          error: null,
          data: table === 'mokubico_conversa_guests' ? [{ user_id: 'existing' }] : fixture.unread,
        }),
      };
      return builder;
    },
    rpc: fixture.rpc,
    channel: () => {
      const channel = { on: () => channel, subscribe: () => channel };
      return channel;
    },
    removeChannel: vi.fn(),
  },
}));
vi.mock('@/components/calls/ActiveCallProvider', () => ({ useActiveCall: () => null }));
vi.mock('@/components/calls/AudioInterruption', () => ({ AudioInterruption: () => null }));
vi.mock('../hooks/useMokubicoRoom', () => ({
  useMokubicoRoom: () => ({
    connect: fixture.connect, leave: fixture.leave, micOn: true, camOn: false,
    toggleScreenShare: fixture.toggleScreenShare, shareBusy: false, screenShareAllowed: fixture.screenShareAllowed,
    connected: true, peers: [], messages: [], reads: {}, avatars: {}, selfId: fixture.userId,
  }),
}));
vi.mock('sonner', () => ({
  toast: Object.assign(fixture.toast, { success: vi.fn(), dismiss: vi.fn(), info: vi.fn(), error: vi.fn() }),
}));

import { GlobalMokubicoSalaInvites } from './GlobalMokubicoSalaInvites';
import MokubicoConversa from '../routes/MokubicoConversa';

const pin = vi.fn();
let queryClient: QueryClient;

function RoomFromRoute() {
  const { state } = useLocation();
  return <MokubicoConversa id="study" minimized={false} acceptedSalaInvite={state?.acceptedSalaInvite === true} onPin={pin} />;
}

beforeEach(() => {
  vi.clearAllMocks();
  fixture.userId = 'host';
  fixture.screenShareAllowed = true;
  fixture.room.status = 'live';
  fixture.unread = [];
  fixture.toast.mockReturnValue('notice');
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe('convidar para uma Sala do MOKUBICO', () => {
  it('convida um contacto elegível para a mesma conversa com a ligação aberta', async () => {
    fixture.rpc.mockResolvedValue({ data: 1, error: null });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter><RoomFromRoute /></MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Convidar pessoas' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    // People already in the room stay listed with their status, but cannot be invited again.
    expect(screen.getByRole('button', { name: /Convidado actual.*Já tem acesso/ })).not.toHaveAttribute('aria-pressed');
    fireEvent.click(await screen.findByRole('button', { name: /Novo contacto/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Convidar 1 pessoa' }));

    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledWith('mokubico_invite_to_sala', {
      p_conversa: 'study', p_user_ids: ['new'],
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(fixture.connect).toHaveBeenCalledExactlyOnceWith(true);
    expect(fixture.leave).not.toHaveBeenCalled();
  });

  it('apresenta um convite pendente, só entra depois de aceitar e inicia com o microfone desligado', async () => {
    fixture.userId = 'new';
    fixture.unread = [{ conversa_id: 'study', title: 'Grupo de estudo' }];
    fixture.rpc.mockResolvedValue({ data: true, error: null });

    const root = (notice?: ReactNode) => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/mokubico']}>
          <GlobalMokubicoSalaInvites />
          <Routes>
            <Route path="/mokubico" element={<h1>MOKUBICO</h1>} />
            <Route path="/mokubico/conversa/study" element={<RoomFromRoute />} />
          </Routes>
          {notice}
        </MemoryRouter>
      </QueryClientProvider>
    );

    const app = render(root());
    await waitFor(() => expect(fixture.toast).toHaveBeenCalled());
    expect(fixture.connect).not.toHaveBeenCalled();
    const notice = fixture.toast.mock.calls[0][0];
    app.rerender(root(notice));
    expect(screen.getByText('Convite para a Sala do MOKUBICO')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Aceitar' }));
    await waitFor(() => expect(fixture.rpc).toHaveBeenCalledWith('mokubico_respond_to_sala_invite', {
      p_conversa: 'study', p_accept: true,
    }));
    await waitFor(() => expect(fixture.connect).toHaveBeenCalledExactlyOnceWith(false));
    expect(screen.queryByRole('button', { name: 'Convidar pessoas' })).not.toBeInTheDocument();
  });
});

it('allows an authorized non-host to start screen sharing without leaving the room', async () => {
  fixture.userId = 'new';
  const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia: vi.fn() } });
  try {
    render(<QueryClientProvider client={queryClient}>
      <MemoryRouter><RoomFromRoute /></MemoryRouter>
    </QueryClientProvider>);
    const share = await screen.findByRole('button', { name: 'Partilhar ecrã' });
    expect(share).toBeEnabled();
    fireEvent.click(share);
    expect(fixture.toggleScreenShare).toHaveBeenCalledOnce();
    expect(fixture.connect).toHaveBeenCalledExactlyOnceWith(true);
    expect(fixture.leave).not.toHaveBeenCalled();
  } finally {
    if (original) Object.defineProperty(navigator, 'mediaDevices', original);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
  }
});

 it('hides screen sharing for a normal account while preserving the call', async () => {
  fixture.userId = 'new'; fixture.screenShareAllowed = false;
  render(<QueryClientProvider client={queryClient}><MemoryRouter><RoomFromRoute /></MemoryRouter></QueryClientProvider>);
  await screen.findByRole('button', {name:'Desligar microfone'});
  expect(screen.queryByRole('button', {name:'Partilhar ecrã'})).toBeNull();
  expect(fixture.leave).not.toHaveBeenCalled();
});
