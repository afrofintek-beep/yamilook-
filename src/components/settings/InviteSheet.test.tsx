import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InviteSheet } from './InviteSheet';
const { rpc, invoke } = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc, functions: { invoke } } }));
vi.mock('./CampaignInvites', () => ({ CampaignInvites: () => <div>Campanhas disponíveis</div> }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'inviter' } }) }));
const trusted = vi.hoisted(() => ({ allowed: false }));
vi.mock('@/features/admin-areas/useAdminAreas', () => ({
  useAdminAreas: () => ({ allowed: { admin_trusted_invites: trusted.allowed }, loading: false, error: null }),
}));
vi.mock('@/components/admin/TrustedInvitesPanel', () => ({
  TrustedInvitesPanel: () => <div>Painel de confiança</div>,
}));
beforeEach(() => { trusted.allowed = false; });
const code = 'A123456789ABCDEF';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
beforeEach(() => { rpc.mockReset(); invoke.mockReset(); invoke.mockResolvedValue({ data: { ok: true }, error: null }); rpc.mockImplementation((name: string) => Promise.resolve({ data: name === 'list_invitation_permissions' ? [] : name === 'can_issue_user_invitation' ? true : { code }, error: null })); });
const show = () => render(<InviteSheet open isAdmin onOpenChange={() => {}} />);
const generate = async () => {
  fireEvent.click(await screen.findByText('Convidar um email específico'));
  fireEvent.change(await screen.findByLabelText('Email da pessoa convidada'), { target: { value: 'new@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gerar código único' }));
  await screen.findByLabelText('Código único de convite');
};
describe('Unique invitations', () => {
  it('follows the keyboard viewport, preserves typed email, and removes listeners on close', async () => {
    const viewport = new EventTarget();
    Object.assign(viewport, { height: 360, offsetTop: 24, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callback(0); return 1; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const remove = vi.spyOn(viewport, 'removeEventListener');
    try {
      const { unmount } = show();
      const input = await screen.findByLabelText('Email da pessoa convidada');
      fireEvent.change(input, { target: { value: 'recipient@example.com' } });
      expect(screen.getByRole('dialog')).toHaveStyle({ height: '360px', top: '24px' });
      Object.assign(viewport, { height: 700, offsetTop: 0 });
      fireEvent(viewport, new Event('resize'));
      expect(screen.getByRole('dialog')).toHaveStyle({ height: '700px', top: '0px' });
      expect(input).toHaveValue('recipient@example.com');
      Object.assign(viewport, { height: 300, scale: 2 });
      fireEvent(viewport, new Event('resize'));
      expect(screen.getByRole('dialog')).toHaveStyle({ height: '700px' });
      unmount();
      expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
      expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function));
    } finally { vi.unstubAllGlobals(); }
  });
  it('closes the invitation panel with its visible close button', async () => {
    const onOpenChange = vi.fn();
    render(<InviteSheet open onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar convites' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
  it('only revokes legacy permissions and directs new authorization to campaigns', async () => {
    let authorized = true;
    rpc.mockImplementation((name: string) => {
      if (name === 'set_invitation_permission') authorized = false;
      return Promise.resolve({ data: name === 'list_invitation_permissions' ? (authorized ? [{ email: 'delegate@example.com', granted_at: '' }] : []) : true, error: null });
    });
    render(<InviteSheet open isAdmin onOpenChange={() => {}} />);
    await screen.findByText('delegate@example.com');
    expect(screen.queryByRole('button', { name: 'Autorizar convites' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retirar autorização' }));
    await waitFor(() => expect(screen.queryByText('delegate@example.com')).not.toBeInTheDocument());
    expect(rpc).toHaveBeenCalledWith('set_invitation_permission', { p_email: 'delegate@example.com', p_allowed: false });
  });
  it('blocks generation for a user without authorization', async () => {
    rpc.mockImplementation((name: string) => Promise.resolve({ data: name === 'list_invitation_permissions' ? [] : false, error: null }));
    show();
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('can_issue_user_invitation', { p_user_id: 'inviter' }));
    expect(screen.queryByRole('button', { name: 'Gerar código único' })).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('issue_user_invitation', expect.anything());
  });
  it('issues a code for the recipient and preserves manual copy after clipboard failure', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    show(); await generate();
    expect(rpc).toHaveBeenCalledWith('issue_user_invitation', { p_email: 'new@example.com' });
    fireEvent.click(screen.getByRole('button', { name: 'Copiar código' }));
    await waitFor(() => expect(screen.getByRole('status', { name: 'Estado do convite por email' })).toHaveTextContent('copia manualmente'));
    expect(screen.getByLabelText('Código único de convite')).toHaveValue(code);
    expect(screen.getByLabelText('Link de convite')).toHaveValue(`https://www.yamilook.com/register?ref=${code}`);
  });
  it('offers optional email and WhatsApp without auto-sending after code generation', async () => {
    show(); await generate();
    expect(invoke).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Enviar por email' })).toBeInTheDocument();
    const whatsapp = screen.getByRole('link', { name: 'Partilhar pelo WhatsApp' });
    expect(whatsapp).toHaveAttribute('target', '_blank');
    expect(whatsapp).toHaveAttribute('rel', 'noopener noreferrer');
    const url = new URL(whatsapp.getAttribute('href')!);
    expect(url.host).toBe('api.whatsapp.com');
    expect(url.searchParams.get('text')).toContain('https://www.yamilook.com/register?ref=' + code);
    expect(screen.getByRole('link', { name: 'Preparar email manual' })).toHaveAttribute('href', expect.stringContaining('mailto:'));
  });
  it('sends the invitation by email only after explicit click', async () => {
    show(); await generate();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar por email' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('send-user-invitation', {
      body: { email: 'new@example.com', code, language: 'pt' },
    }));
    expect(screen.getByRole('status', { name: 'Estado do convite por email' })).toHaveTextContent('aceitou o convite para envio');
  });
  it('offers manual email if the automatic service is not configured', async () => {
    invoke.mockResolvedValue({ data: { error: 'email_not_configured' }, error: null });
    show(); await generate();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar por email' }));
    await waitFor(() => expect(screen.getByRole('status', { name: 'Estado do convite por email' })).toHaveTextContent('ainda não está configurado'));
    expect(screen.getByRole('link', { name: 'Preparar email manual' })).toBeInTheDocument();
  });
  it('hides the old invitation when the recipient changes', async () => {
    show(); await generate();
    fireEvent.change(await screen.findByLabelText('Email da pessoa convidada'), { target: { value: 'other@example.com' } });
    expect(screen.queryByRole('button', { name: 'Enviar por email' })).not.toBeInTheDocument();
  });
  it('never exposes a code if the server rejects generation', async () => {
    rpc.mockImplementation((name: string) => Promise.resolve(name === 'can_issue_user_invitation' ? { data: true, error: null } : { data: null, error: { code: 'P0001', message: 'Este email já tem conta. Usa a opção de entrar.', details: null, hint: null } }));
    show();
    fireEvent.click(await screen.findByText('Convidar um email específico'));
    fireEvent.change(await screen.findByLabelText('Email da pessoa convidada'), { target: { value: 'old@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gerar código único' }));
    await waitFor(() => expect(screen.getByRole('status', { name: 'Estado do convite por email' })).toHaveTextContent('Este email já tem conta. Usa a opção de entrar.'));
    expect(screen.queryByLabelText('Código único de convite')).not.toBeInTheDocument();
  });
});

it('shows trusted invitations without granting individual invitations and hides them on revocation', async () => {
  trusted.allowed = true;
  rpc.mockResolvedValue({ data: false, error: null });
  const sheet = () => <InviteSheet open onOpenChange={() => {}} />;
  const view = render(sheet());
  expect(await screen.findByText('Painel de confiança')).toBeInTheDocument();
  expect(screen.queryByText(/No MVP/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Gerar código único' })).not.toBeInTheDocument();
  expect(screen.getByText('Campanhas disponíveis')).toBeInTheDocument();
  trusted.allowed = false;
  view.rerender(sheet());
  expect(screen.queryByText('Painel de confiança')).not.toBeInTheDocument();
  expect(screen.getByText(/No MVP/)).toBeInTheDocument();
});
