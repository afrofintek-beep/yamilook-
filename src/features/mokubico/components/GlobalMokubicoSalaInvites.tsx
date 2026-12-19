import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { supabase } from '@/integrations/supabase/client';

type SalaInvite = { conversa_id: string; title: string | null };

function SalaInviteNotice({ invite, respond }: {
  invite: SalaInvite;
  respond: (accept: boolean) => Promise<void>;
}) {
  useUiLocale();
  const [sending, setSending] = useState(false);

  const answer = async (accept: boolean) => {
    setSending(true);
    try {
      await respond(accept);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-w-0 space-y-2">
      <div className="font-semibold">{uiText("Convite para a Sala do MOKUBICO")}</div>
      {invite.title && <p className="break-words text-sm">{invite.title}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => answer(true)} disabled={sending}>{uiText("Aceitar")}</Button>
        <Button size="sm" variant="outline" onClick={() => answer(false)} disabled={sending}>{uiText("Recusar")}</Button>
      </div>
    </div>
  );
}

function SalaInvites({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const queryClient = useQueryClient();
  const notices = useRef(new Map<string, string | number>());
  const active = useRef(false);

  const { data: invites } = useQuery({
    queryKey: ['mokubico-sala-invites', userId],
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from('mokubico_sala_invites')
        .select('conversa_id, title, created_at')
        .eq('user_id', userId)
        .eq('status', 'pending')
        .order('created_at')
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: 30_000,
  });

  useEffect(() => {
    active.current = true;
    const shown = notices.current;
    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['mokubico-sala-invites', userId] }); };
    const channel = supabase.channel(`mokubico-sala-invites-${userId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'mokubico_sala_invites', filter: `user_id=eq.${userId}`,
      }, refresh)
      .subscribe((status) => { if (status === 'SUBSCRIBED') refresh(); });

    return () => {
      active.current = false;
      void supabase.removeChannel(channel);
      shown.forEach((toastId) => toast.dismiss(toastId));
      shown.clear();
    };
  }, [queryClient, userId]);

  useEffect(() => {
    if (!invites) return;
    const shown = notices.current;
    const key = (row: { conversa_id: string; created_at: string }) => row.conversa_id + ':' + row.created_at;
    const pending = new Set(invites.map(key));
    for (const [conversaId, toastId] of shown) {
      if (!pending.has(conversaId)) {
        toast.dismiss(toastId);
        shown.delete(conversaId);
      }
    }
    for (const invite of invites) {
      if (shown.has(key(invite))) continue;

      const respond = async (accept: boolean) => {
        const { data, error } = await supabase.rpc('mokubico_respond_to_sala_invite', {
          p_conversa: invite.conversa_id,
          p_accept: accept,
        });
        if (!active.current) return;
        if (error) {
          toast.error(uiText("Não foi possível responder ao convite."));
          return;
        }

        const queryKey = ['mokubico-sala-invites', userId];
        await queryClient.cancelQueries({ queryKey });
        if (!active.current) return;
        queryClient.setQueryData<SalaInvite[]>(queryKey,
          (previous) => previous?.filter((row) => row.conversa_id !== invite.conversa_id));

        if (!data) {
          toast.info(uiText("Já não é possível responder a este convite."));
        } else if (accept) {
          void queryClient.invalidateQueries({ queryKey: ['mokubico-conversas'] });
          void queryClient.invalidateQueries({ queryKey: ['mokubico-live-spaces', userId] });
          navigateRef.current(`/mokubico/conversa/${invite.conversa_id}`, { state: { acceptedSalaInvite: true } });
        }
      };

      const toastId = toast(
        <SalaInviteNotice invite={invite} respond={respond} />,
        { duration: Infinity, dismissible: false },
      );
      shown.set(key(invite), toastId);
    }
  }, [invites, queryClient, userId]);

  return null;
}

export function GlobalMokubicoSalaInvites() {
  const userId = useAuth().user?.id;
  return userId ? <SalaInvites key={userId} userId={userId} /> : null;
}
