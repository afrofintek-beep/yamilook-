import { uiServerMessage } from '@/i18n/server-copy';
import { uiText, uiLocale, useUiLocale } from '@/i18n/ui-copy';
import { useAdminAreas } from '@/features/admin-areas/useAdminAreas';
import { accessDashboardCopy } from '@/features/access-dashboard/copy';
import { TrustedInvitesPanel } from '@/components/admin/TrustedInvitesPanel';
import { CampaignInvites } from './CampaignInvites';
import { useState, useEffect } from 'react';
import { useAppSurface } from '@/lib/app-surface';
import { ContactInviteActions } from './ContactInviteActions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { supabase } from '@/integrations/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { buildInviteUrl } from '@/lib/referral';
import { buildEmailInviteDraftUrl, buildWhatsAppInviteUrl } from '@/lib/invite-delivery';

// Keep the generated database snapshot untouched until the migration is applied.
type InvitationDatabase = Omit<Database, 'public'> & {
  public: Omit<Database['public'], 'Functions'> & {
    Functions: Database['public']['Functions'] & {
      can_issue_user_invitation: { Args: { p_user_id: string }; Returns: boolean };
      list_invitation_permissions: { Args: Record<string, never>; Returns: { email: string; granted_at: string }[] };
      set_invitation_permission: { Args: { p_email: string; p_allowed: boolean }; Returns: undefined };
      issue_user_invitation: { Args: { p_email: string }; Returns: Json };
    };
  };
};
const invitationClient = supabase as unknown as SupabaseClient<InvitationDatabase>;

function invitationErrorMessage(error: unknown, fallback: string): string {
  // RPC errors are plain PostgREST objects, not necessarily Error instances.
  if (typeof error === 'object' && error !== null && 'code' in error &&
      error.code === 'P0001' && 'message' in error && typeof error.message === 'string') {
    return uiServerMessage(error.message, fallback);
  }
  return error instanceof Error ? uiServerMessage(error.message, fallback) : fallback;
}

interface InviteSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin?: boolean;
}

export function InviteSheet({ open, onOpenChange, isAdmin = false }: InviteSheetProps) {
  useUiLocale();
  const isKosolola = useAppSurface() === 'papos';
  const brand = isKosolola ? 'KOSOLOLA' : 'YAMILOOK';
  const [viewportStyle, setViewportStyle] = useState<{ top: number; height: number }>();
  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    let frame = 0;
    const update = () => {
      // Preserve the user's pinch zoom; only follow keyboard/browser resizing.
      if (viewport && Math.abs(viewport.scale - 1) > 0.01) return;
      setViewportStyle({ top: viewport?.offsetTop ?? 0, height: viewport?.height ?? window.innerHeight });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [open]);
  const { user } = useAuth();
  const userId = user?.id;
  const [allowedUser, setAllowedUser] = useState<string | null>(null);
  const allowed = isAdmin && !!userId && allowedUser === userId;
  const [delegates, setDelegates] = useState<{ email: string; granted_at: string }[]>([]);
  const [managing, setManaging] = useState(false);
  useEffect(() => {
    setAllowedUser(null);
    setCode('');
    setDelegates([]);
    if (!open || !userId) return;
    let active = true;
    invitationClient.rpc('can_issue_user_invitation', { p_user_id: userId }).then(({ data, error }) => {
      if (active) setAllowedUser(!error && data === true ? userId : null);
    });
    if (isAdmin) invitationClient.rpc('list_invitation_permissions', {}).then(({ data, error }) => {
      if (active && !error) setDelegates(data ?? []);
    });
    return () => { active = false; };
  }, [open, userId, isAdmin]);
  const managePermission = async (address: string, grant: boolean) => {
    setManaging(true);
    try {
      const { error } = await invitationClient.rpc('set_invitation_permission', { p_email: address.trim().toLowerCase(), p_allowed: grant });
      if (error) throw error;
      const result = await invitationClient.rpc('list_invitation_permissions', {});
      if (result.error) throw result.error;
      setDelegates(result.data ?? []);
      setStatus(grant ? uiText("Autorização concedida.") : uiText("Autorização retirada."));
    } catch (error) {
      setStatus(invitationErrorMessage(error, uiText("Não foi possível alterar a autorização.")));
    } finally { setManaging(false); }
  };
  const [status, setStatus] = useState('');
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [issuing, setIssuing] = useState(false);
  const [issuedFor, setIssuedFor] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const issue = async () => {
    if (!allowed) return;
    setIssuing(true);
    setStatus('');
    try {
      const { data, error } = await invitationClient.rpc('issue_user_invitation', { p_email: email.trim().toLowerCase() });
      if (error) throw error;
      const result = data as { code?: string } | null;
      if (!result?.code) throw new Error(uiText("Não foi possível gerar o convite."));
      setCode(result.code);
      setIssuedFor(email.trim().toLowerCase());
    } catch (error) {
      setStatus(invitationErrorMessage(error, uiText("Não foi possível gerar o convite. Tenta novamente.")));
    } finally {
      setIssuing(false);
    }
  };
  const url = code ? buildInviteUrl(code) : '';

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(uiText("Copiado. Cola o convite na mensagem para o teu convidado."));
    } catch {
      setStatus(uiText("Não foi possível copiar automaticamente. Selecciona o código ou o link acima e copia manualmente."));
    }
  };

  const sendEmail = async () => {
    if (!allowed || !code || !issuedFor || sendingEmail) return;
    setSendingEmail(true);
    setStatus('');
    try {
      const { data, error } = await supabase.functions.invoke('send-user-invitation', {
        body: { email: issuedFor, code, language: uiLocale() },
      });
      if (error || !data?.ok) {
        const responseStatus = (error as { context?: { status?: number } } | null)?.context?.status;
        setStatus(responseStatus === 503 || data?.error === 'email_not_configured'
          ? uiText("O envio automático ainda não está configurado. Usa «Preparar email manual» ou WhatsApp.")
          : uiText("Não foi possível enviar o convite por email. Usa o envio manual ou tenta novamente."));
        return;
      }
      setStatus(uiText("O serviço de email aceitou o convite para envio. A entrega na caixa de correio ainda não está confirmada."));
    } catch {
      setStatus(uiText("Não foi possível enviar o convite por email. Usa o envio manual ou WhatsApp."));
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(value) => { setStatus(''); onOpenChange(value); }}>
      <SheetContent side="right" hideCloseButton style={viewportStyle} className="w-full max-w-full sm:max-w-md h-screen-safe flex flex-col overflow-hidden p-0 pt-[env(safe-area-inset-top,0px)] [&_input]:text-base md:[&_input]:text-sm">
        <SheetHeader className="shrink-0 border-b pl-6 pr-[max(0.5rem,env(safe-area-inset-right,0px))] py-2">
          <div className="flex items-center justify-between gap-3 text-left">
            <SheetTitle className="min-w-0">{isKosolola ? uiText("Convidar para a KOSOLOLA") : uiText("Convidar para o Yamilook")}</SheetTitle>
            <SheetClose aria-label={uiText("Fechar convites")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-5 w-5" aria-hidden="true" />
            </SheetClose>
          </div>
        </SheetHeader>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain break-words px-6 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
          <SheetDescription>{uiText("Convida alguém pelos contactos do telemóvel, por WhatsApp ou email. Cada convite só pode ser utilizado por uma pessoa.{{value1}}", { value1: isKosolola ? uiText(" O registo é feito na Yamilook, com a mesma conta para entrar na KOSOLOLA.") : "" })}</SheetDescription>
        {open && userId && !isKosolola && (
          <TrustedInviteSection key={`${userId}:${user?.last_sign_in_at}`} individualAllowed={allowed} />
        )}
        {open && userId && <CampaignInvites key={userId} />}
        {allowed ? <>
        {open && <ContactInviteActions key={userId} />}
        <details className="mt-6 border-t pt-4">
        <summary className="cursor-pointer font-medium">{uiText("Convidar um email específico")}</summary>
        <form className="space-y-3 mt-6" onSubmit={(event) => { event.preventDefault(); void issue(); }}>
          <label htmlFor="invite-email" className="block font-medium">{uiText("Email da pessoa convidada")}</label>
          <Input id="invite-email" type="email" autoCapitalize="none" autoCorrect="off" required value={email} disabled={issuing}
            onChange={(event) => { setEmail(event.target.value); setCode(''); setStatus(''); }} />
          <Button type="submit" disabled={issuing || !email.trim()} className="w-full">
            {issuing ? uiText("A gerar convite…") : uiText("Gerar código único")}
          </Button>
        </form>
        {code ? (
          <div className="space-y-4 mt-6">
            <p>{uiText("Convite para {{value1}}. Este código é de utilização única.", { value1: (issuedFor) ?? "" })}</p>
            <label htmlFor="invite-code" className="block font-medium">{uiText("Código único de convite")}</label>
            <Input id="invite-code" value={code} readOnly onFocus={(event) => event.target.select()} className="text-xl font-mono" />
            <Button className="w-full" onClick={() => void copy(code)}>{uiText("Copiar código")}</Button>
            <label htmlFor="invite-link" className="block font-medium">{uiText("Link de convite")}</label>
            <Input id="invite-link" value={url} readOnly onFocus={(event) => event.target.select()} />
            <Button variant="outline" className="w-full" onClick={() => void copy(url)}>{uiText("Copiar link")}</Button>
            <div className="space-y-3 border-t border-border pt-4">
              <p className="font-medium">{uiText("Como queres enviar o convite?")}</p>
              <Button className="w-full" disabled={sendingEmail || !allowed} onClick={() => void sendEmail()}>
                {sendingEmail ? uiText("A enviar email…") : uiText("Enviar por email")}
              </Button>
              <Button variant="outline" className="w-full" asChild>
                <a href={buildWhatsAppInviteUrl(issuedFor, code, brand)} target="_blank" rel="noopener noreferrer">{uiText("Partilhar pelo WhatsApp")}</a>
              </Button>
              <Button variant="ghost" className="w-full" asChild>
                <a href={buildEmailInviteDraftUrl(issuedFor, code, brand)}>{uiText("Preparar email manual")}</a>
              </Button>
              <p className="text-xs text-muted-foreground">{uiText("No WhatsApp e no email manual, confirma o destinatário e o envio na aplicação escolhida.")}</p>
            </div>
          </div>
        ) : (
          <p className="mt-6">{uiText("Os convites destinam-se a pessoas que ainda não têm conta na Yamilook.")}</p>
        )}
        </details>
        </> : isKosolola ? <p className="mt-6">{uiText("No MVP, apenas o administrador e as pessoas por ele autorizadas podem enviar convites.")}</p> : null}
        <p className="text-sm text-muted-foreground mt-4" role="status" aria-label={uiText("Estado do convite por email")}>{status}</p>
        {isAdmin && <section className="mt-8 space-y-3 border-t pt-4">
          <h3 className="font-semibold">{uiText("Autorizações anteriores")}</h3>
          <p className="text-sm text-muted-foreground">{uiText("Estas autorizações mantêm os convites individuais antigos válidos. Novas autorizações são feitas em Administração → Campanhas de convites.")}</p>
          {delegates.map((delegate) => <div key={delegate.email} className="flex items-center justify-between gap-2">
            <span className="break-all text-sm">{delegate.email}</span>
            <Button variant="outline" disabled={managing} onClick={() => void managePermission(delegate.email, false)}>{uiText("Retirar autorização")}</Button>
          </div>)}
        </section>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function TrustedInviteSection({ individualAllowed }: { individualAllowed: boolean }) {
  const access = useAdminAreas();
  const copy = accessDashboardCopy(useUiLocale());
  if (access.error) return <div className="mt-4" role="alert">
    <p>{copy.accessUnavailable}</p>
    <Button variant="outline" onClick={() => void access.retry()}>{copy.retry}</Button>
  </div>;
  if (access.loading) return <p role="status">{copy.checking}</p>;
  if (access.allowed.admin_trusted_invites) return <div className="mt-4"><TrustedInvitesPanel /></div>;
  return individualAllowed ? null : <p className="mt-6">{uiText("No MVP, apenas o administrador e as pessoas por ele autorizadas podem enviar convites.")}</p>;
}
