import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { uiText } from '@/i18n/ui-copy';
import { MokubicoInviteSheet, type InvitedUser } from './MokubicoInviteSheet';

export function MokubicoSalaInviteButton({ conversaId, present }: { conversaId: string; present: ReadonlySet<string> }) {
  const [states, setStates] = useState<Map<string, string> | null>(null);
  const [loading, setLoading] = useState(false);

  const openPicker = async () => {
    setLoading(true);
    try {
      const [guests, invites] = await Promise.all([
        supabase.from('mokubico_conversa_guests').select('user_id').eq('conversa_id', conversaId),
        supabase.from('mokubico_sala_invites').select('user_id,status').eq('conversa_id', conversaId),
      ]);
      if (guests.error || invites.error) {
        toast.error(uiText("Não foi possível convidar."));
        return;
      }
      const next = new Map<string, string>();
      for (const row of invites.data) next.set(row.user_id, row.status);
      for (const row of guests.data) next.set(row.user_id, 'guest');
      setStates(next);
    } finally {
      setLoading(false);
    }
  };

  const remind = async (id: string) => {
    try {
      if (states?.get(id) === 'pending') {
        const client = supabase as unknown as {
          rpc(name: 'mokubico_resend_sala', args: { p_conversa: string; p_user: string }): Promise<{ data: boolean; error: unknown }>;
        };
        const { data, error } = await client.rpc('mokubico_resend_sala', { p_conversa: conversaId, p_user: id });
        if (error) throw error;
        if (data) toast.success(uiText("Convite reenviado."));
        else toast.info(uiText("Verifica se o convite continua pendente e aguarda um minuto entre envios."));
        await openPicker();
        return;
      }
      const url = new URL('/mokubico/conversa/' + conversaId, window.location.origin).href;
      if (navigator.share) await navigator.share({ title: 'MOKUBICO', url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success(uiText("Link copiado."));
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) toast.error(uiText("Não foi possível enviar o convite."));
    }
  };

  const sendInvites = async (users: InvitedUser[]) => {
    const { data, error } = await supabase.rpc('mokubico_invite_to_sala', {
      p_conversa: conversaId,
      p_user_ids: users.map(({ id }) => id),
    });
    if (error) {
      switch (error.message) {
        case 'sala_full':
          toast.error(uiText("A Sala tem lugar para oito pessoas, incluindo o anfitrião e os convites pendentes."));
          break;
        case 'sala_unavailable':
          toast.error(uiText("Esta conversa terminou."));
          break;
        default:
          toast.error(uiText("Não foi possível convidar."));
      }
      return false;
    }

    if (data === 0) {
      toast.info(uiText("Nenhum convite novo foi enviado."));
    } else {
      toast.success(uiText("Convites enviados: {{sent}} de {{total}}", { sent: data, total: users.length }));
    }
    return true;
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 gap-1.5 rounded-full px-2"
        onClick={openPicker} disabled={loading} aria-busy={loading}>
        <UserPlus className="h-4 w-4" aria-hidden="true" />
        {uiText("Convidar pessoas")}
      </Button>
      {states && (
        <MokubicoInviteSheet open selected={[]} states={states} present={present} remind={remind} requireSelection
          onOpenChange={(open) => { if (!open) setStates(null); }}
          onConfirm={sendInvites} />
      )}
    </>
  );
}
