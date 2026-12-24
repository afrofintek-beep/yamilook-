import { useRef, useState } from 'react';
import { uiText } from '@/i18n/ui-copy';
import { useAuth } from '@/hooks/useAuth';
import { useContacts } from '@/hooks/useContacts';
import { useConversations } from '@/hooks/useChat';
import { useMediaUpload } from '@/hooks/useMediaUpload';
import { createChatConversation } from '@/lib/chat-conversations';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

type Recipient = { key: string; name: string; avatar?: string | null; conversationId?: string; contactId?: string; group?: boolean };
type Attempt = { id: string; conversationId?: string; media?: { url: string; thumbnailUrl?: string; durationSeconds?: number }; sent?: boolean };

export default function KosololaFileSend({ file, setBusy, onSent }: {
  file: File; setBusy: (busy: boolean) => void; onSent: () => void;
}) {
  const { user } = useAuth();
  const { conversations, loading } = useConversations();
  const { contacts, loading: waiting, error } = useContacts();
  const { uploadMedia } = useMediaUpload();
  const [search, setSearch] = useState('');
  const [keys, select] = useState<string[]>([]);
  const [status, report] = useState('');
  const attempts = useRef(new Map<string, Attempt>());
  const running = useRef(false);
  const represented = new Set<string>();
  const blocked = new Set(contacts.filter(contact => contact.is_blocked).map(contact => contact.contact_user_id));
  const recipients: Recipient[] = conversations.filter(conversation => conversation.type === 'group' || !conversation.participants?.some(member => member.user_id !== user?.id && blocked.has(member.user_id))).map(conversation => {
    const other = conversation.participants?.find(member => member.user_id !== user?.id);
    if (conversation.type !== 'group' && other) represented.add(other.user_id);
    return { key: conversation.id, conversationId: conversation.id, name: conversation.type === 'group' ? conversation.name || 'Grupo' : other?.profile?.display_name || 'Conversa', avatar: conversation.type === 'group' ? conversation.avatar_url : other?.profile?.avatar_url, group: conversation.type === 'group' };
  });
  for (const contact of contacts) {
    if (contact.is_blocked || represented.has(contact.contact_user_id) || contact.contact_user_id === user?.id) continue;
    recipients.push({ key: `contact:${contact.contact_user_id}`, contactId: contact.contact_user_id, name: contact.nickname || contact.profile?.display_name || 'Contacto', avatar: contact.profile?.avatar_url });
  }
  const visibleRecipients = recipients.filter(recipient => recipient.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));

  const attemptKey = (r: Recipient) => user?.id + ':' + r.key;
  const targets = recipients.filter(r => keys.includes(r.key) && !attempts.current.get(attemptKey(r))?.sent);
  async function send() {
    if (!user || running.current || !targets.length) return;
    running.current = true;
    setBusy(true);
    report(uiText("A enviar…"));
    let count = 0;
    for (const r of targets) {
      try {
        const key = attemptKey(r);
        const a: Attempt = attempts.current.get(key) ?? { id: crypto.randomUUID(), conversationId: r.conversationId };
        attempts.current.set(key, a);
        if (!a.conversationId && r.contactId) {
          const result = await createChatConversation([r.contactId]);
          if (result.error) throw result.error;
          a.conversationId = result.data?.id;
        }
        if (!a.conversationId) throw new Error('Missing conversation');
        const video = file.type.startsWith('video/');
        const kind = video ? 'video' : file.type.startsWith('image/') ? 'image' : 'file';
        const media = a.media ?? await uploadMedia(file, kind, { conversationId: a.conversationId, videoPoster: video });
        if (!media?.url) throw new Error('Upload failed');
        a.media = media;
        const { error: failure } = await supabase.from('messages').insert({
          id: a.id, conversation_id: a.conversationId, sender_id: user.id, content: file.name,
          message_type: kind, media_url: media.url, thumbnail_url: media.thumbnailUrl ?? null,
          duration_seconds: media.durationSeconds ?? null, is_view_once: false
        });
        if (failure) {
          const { data } = await supabase.from('messages').select('id').eq('id', a.id)
            .eq('sender_id', user.id).eq('conversation_id', a.conversationId).eq('media_url', media.url).maybeSingle();
          if (!data) throw failure;
        }
        a.sent = true;
        count++;
      } catch { /* Keep the same message ID and private upload for retry. */ }
    }
    running.current = false;
    setBusy(false);
    report(count === targets.length ? uiText("Enviado na Kosolola.") :
      uiText("Envio por confirmar. Tenta novamente para os destinatários ainda seleccionados."));
    select(targets.filter(r => !attempts.current.get(attemptKey(r))?.sent).map(r => r.key));
    if (count === targets.length) onSent();
  }
  if (loading || waiting) return <p>{uiText("A carregar…")}</p>;
  if (!user || error) return <p role="alert">{uiText("Não foi possível carregar os contactos.")}</p>;
  return <fieldset disabled={running.current} className="space-y-2">
    <legend>Kosolola · {file.name}</legend>
    <input type="search" className="w-full rounded border bg-background p-2" placeholder={uiText("Pesquisar contactos e grupos")} value={search} onChange={e => setSearch(e.target.value)} />
    <div className="max-h-48 overflow-y-auto">
      {!visibleRecipients.length && <p>{uiText("Sem resultados")}</p>}
      {visibleRecipients.map(r => {
        const sent = attempts.current.get(attemptKey(r))?.sent;
        return <label key={r.key} className="flex items-center gap-2 py-3">
          <input type="checkbox" disabled={sent} checked={keys.includes(r.key)} onChange={e => select(e.target.checked ? [...keys, r.key] : keys.filter(k => k !== r.key))} />
          {r.name} {r.group && uiText("(Grupo)")} {sent && '✓'}
        </label>;
      })}
    </div>
    <Button type="button" disabled={!targets.length} onClick={send}>{uiText("Enviar")} ({targets.length})</Button>
    <p role="status">{status}</p>
  </fieldset>;
}
