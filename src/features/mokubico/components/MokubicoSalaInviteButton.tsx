import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { uiText } from '@/i18n/ui-copy';
import { MokubicoInviteSheet, type InvitedUser } from './MokubicoInviteSheet';

export function MokubicoSalaInviteButton({ conversaId }: { conversaId: string }) {
  const [excludedIds, setExcludedIds] = useState<Set<string> | null>(null);
  const [loading, setLoading] = useState(false);

  const openPicker = async () => {
    setLoading(true);
    try {
      const [guests, invites] = await Promise.all([
        supabase.from('mokubico_conversa_guests').select('user_id').eq('conversa_id', conversaId),
        supabase.from('mokubico_sala_invites').select('user_id').eq('conversa_id', conversaId),
      ]);
      if (guests.error || invites.error) {
        toast.error(uiText("Não foi possível convidar."));
        return;
      }
      setExcludedIds(new Set([...guests.data, ...invites.data].map(({ user_id }) => user_id)));
    } finally {
      setLoading(false);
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
      {excludedIds && (
        <MokubicoInviteSheet open selected={[]} excludedIds={excludedIds} requireSelection
          onOpenChange={(open) => { if (!open) setExcludedIds(null); }}
          onConfirm={sendInvites} />
      )}
    </>
  );
}
