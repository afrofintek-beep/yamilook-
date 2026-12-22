import { QRCodeSVG } from 'qrcode.react';
import { useContacts } from '@/hooks/useContacts';
import { lazy, Suspense, useState } from 'react';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useConversations } from '@/hooks/useChat';
import { useActiveCall } from '@/components/calls/ActiveCallProvider';
import { useToast } from '@/hooks/use-toast';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import BottomNav from '@/components/BottomNav';
const Editor = lazy(async () => ({ default: (await import('@/components/profile/ProfileEditSheet')).ProfileEditSheet }));
export default function PaposProfile() {
  useUiLocale();
  const { userId } = useParams(); const { user, profile } = useAuth(); const navigate = useNavigate(); const call = useActiveCall();
  const { createConversation } = useConversations(); const { toast } = useToast(); const own = !userId || userId === user?.id;
  const targetId = own ? user?.id : userId;
  const [editing, setEditing] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['papos-profile', targetId, own ? 'private' : 'public'],
    enabled: !!targetId,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    queryFn: async () => {
      // Keep the two typed relations separate; a table/view union loses the
      // common result shape in the generated PostgREST overloads.
      const fields = 'id,display_name,username,avatar_url,bio';
      const result = own
        ? await supabase.from('profiles').select('id,display_name,username,avatar_url,bio,profile_theme_color,photos_visibility').eq('id', targetId!).maybeSingle()
        : await supabase.from('public_profiles').select(fields).eq('id', targetId!).maybeSingle();
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const person = own ? data ?? profile : data;
  const editable = own && user && profile?.id === user.id && data?.id === user.id &&
    'photos_visibility' in data && 'profile_theme_color' in data && !isError ? data : null;
  const visibility = editable?.photos_visibility;
  const message = async () => { if (!userId) return; const result = await createConversation([userId]); if (result.error || !result.data) { toast({ title: uiText("Não foi possível abrir a conversa"), variant: 'destructive' }); return; } navigate(`/chat/${result.data.id}`); };
  return <div className="h-screen-safe pb-[calc(5rem+env(safe-area-inset-bottom,0px))] bg-background flex flex-col">
    <header className="safe-top shrink-0 border-b p-4"><Button asChild variant="ghost"><Link to="/papos">{uiText("Voltar às conversas")}</Link></Button></header>
    <main className="flex-1 overflow-y-auto p-6 max-w-md w-full mx-auto space-y-5">
      {!own && isLoading ? <p role="status">{uiText("A carregar perfil…")}</p> : !person || (!own && isError) ? <p role="alert">{uiText("Perfil indisponível.")}</p> : <>
        <Avatar className="w-24 h-24"><AvatarImage src={person.avatar_url || ''} alt={uiText('Fotografia de {{name}}', { name: person.display_name || person.username })} className="object-cover" /><AvatarFallback>{person.display_name?.[0] || 'P'}</AvatarFallback></Avatar>
        <h1 className="text-2xl font-bold break-words">{person.display_name}</h1><p className="text-muted-foreground">@{person.username}</p><p className="whitespace-pre-wrap break-words">{person.bio}</p>
        {!own && <div className="grid gap-3"><Button onClick={() => void message()}>{uiText("Enviar mensagem")}</Button><Button variant="outline" onClick={() => void call?.startCall(userId!, 'voice')}>{uiText("Chamada de voz")}</Button><Button variant="outline" onClick={() => void call?.startCall(userId!, 'video')}>{uiText("Videochamada")}</Button></div>}
        {own && user && person.id === user.id && <TapCard id={user.id} />}
        {!own && userId && person.id === userId && <TapRequest key={userId} id={userId} />}
        {own ? <>
          <Button variant="outline" className="w-full" disabled={!editable} onClick={() => setEditing(editable?.id ?? null)}>
            {uiText("Editar o meu perfil na Yamilook")}
          </Button>
          {editable && profile && editing === editable.id && (
            <Suspense fallback={<p role="status">{uiText("A carregar…")}</p>}>
              <Editor key={editing} open onOpenChange={open => { if (!open) setEditing(null); }}
                profile={{ ...profile, avatar_url: editable.avatar_url, bio: editable.bio,
                  display_name: editable.display_name ?? profile.display_name,
                  username: editable.username ?? profile.username,
                  profile_theme_color: typeof editable.profile_theme_color === 'string' ? editable.profile_theme_color : '#6366f1',
                  photos_visibility: visibility === 'everyone' || visibility === 'nobody' ? visibility : 'friends' }}
                onUpdate={() => { void refetch(); }} />
            </Suspense>
          )}
        </> : <Button asChild variant="outline" className="w-full"><a href={`https://www.yamilook.com/profile/${encodeURIComponent(userId!)}`}>{uiText("Ver perfil e Muxi na Yamilook")}</a></Button>}
      </>}
    </main><BottomNav /></div>;
}


function TapRequest({ id }: { id: string }) {
  const { contacts, friendRequests, loading, error, sendFriendRequest } = useContacts();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const { toast } = useToast();
  if (loading || error || contacts.some(c => c.contact_user_id === id)) return null;
  if (sent || friendRequests.some(r => r.sender_id === id || r.receiver_id === id))
    return <Link to="/contacts">{uiText("Ver pedidos de contacto")}</Link>;
  return <Button variant="outline" disabled={busy} onClick={async () => {
    if (!window.confirm(uiText("Enviar pedido de contacto?"))) return;
    setBusy(true);
    try {
      const result = await sendFriendRequest(id);
      if (result.error) throw result.error;
      setSent(true);
      toast({ title: uiText("Request sent") });
    } catch {
      toast({ title: uiText("Não foi possível enviar o pedido."), variant: "destructive" });
    } finally { setBusy(false); }
  }}>{uiText("Adicionar contacto")}</Button>;
}

function TapCard({ id }: { id: string }) {
  const url = 'https://www.kosolola.com/papos-app/profile/' + encodeURIComponent(id);
  const { toast } = useToast();
  return <details className="rounded-xl border p-4">
    <summary className="cursor-pointer font-semibold">KOSOLOLA TAP · NFC / QR</summary>
    <div className="mt-4 grid gap-3">
      <div className="mx-auto bg-white p-4 rounded-lg"><QRCodeSVG value={url} size={160} /></div>
      <p className="text-sm">{uiText("Grave esta ligação como URL numa etiqueta NFC. Quem tiver a ligação poderá abrir o seu perfil após iniciar sessão.")}</p>
      <input readOnly value={url} aria-label="KOSOLOLA TAP URL" onFocus={e => e.target.select()} className="w-full min-w-0 bg-muted rounded p-2 text-xs" />
      <Button onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          toast({ title: uiText("Link copied to clipboard!") });
        } catch { toast({ title: uiText("Seleccione e copie a ligação.") }); }
      }}>{uiText("Copiar ligação")}</Button>
    </div>
  </details>;
}
