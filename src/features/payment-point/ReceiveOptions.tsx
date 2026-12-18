import { SplitBill } from './SplitBill';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useContacts } from '@/hooks/useContacts';
import { createChatConversation } from '@/lib/chat-conversations';
import { Button } from '@/components/ui/button';
import { RequestPayment } from './RequestPayment';
import { useReceiveLabels } from './receive-labels';

import { useAuth } from '@/hooks/useAuth';
import { useConversations } from '@/hooks/useChat';
import { Input } from '@/components/ui/input';
import { normalizePhone, phoneAccessEnabled, phoneDirectory } from '@/features/phone-access/api';
import type { PaymentOrder } from './api';
import { ScanPayment } from './ScanPayment';

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function words(value: string) {
  return fold(value).replace(/^(?:envia|enviar|partilha|partilhar)\b.*?\s(?:a|ao|para a|para o|para)\s+/, '').replace(/[.!?]+$/, '').split(/\s+/).filter(Boolean);
}
type Person = { id: string; name: string; alias?: string; photo?: string | null; search: string; chat?: string; group?: boolean; favorite?: boolean };
export function ContactPicker({ shareId, suggested, history = [] }: { history?: PaymentOrder[]; shareId?: string; suggested?: string }) {
  const copy = useReceiveLabels();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { conversations } = useConversations();
  const { contacts, loading, error } = useContacts();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(6);
  const [scan, setScan] = useState(false);
  const [match, setMatch] = useState<string[] | null>(null);
  const [notice, setNotice] = useState('');
  const people = new Map<string, Person>();
  const blocked = new Set(contacts.filter(c => c.is_blocked).map(c => c.contact_user_id));
  for (const c of contacts) {
    const id = c.contact_user_id;
    if (!user || c.user_id !== user.id || blocked.has(id) || id === user?.id) continue;
    const p = c.profile;
    people.set(id, { id, name: c.nickname || p?.display_name || p?.username || 'Contacto',
      alias: p?.username, photo: p?.avatar_url, favorite: c.is_favorite,
      search: fold([c.nickname,p?.display_name,p?.username].join(' ')) });
  }
  const recent: Person[] = [];
  for (const chat of conversations) {
    if (!user) continue;
    const group = chat.type === 'group';
    if (group && !shareId) continue;
    if (!group && chat.participants?.filter(p => p.user_id !== user?.id).length !== 1) continue;
    const other = chat.participants?.find(p => p.user_id !== user?.id);
    const id = group ? 'group:' + chat.id : other?.user_id;
    if (!id || blocked.has(id) || people.get(id)?.chat) continue;
    const name = group ? chat.name || 'Grupo' : other?.profile?.display_name;
    if (!name && !people.has(id)) continue;
    const person = { ...(people.get(id) || { id, name: name || 'Contacto', alias: group ? undefined : other?.profile?.username, search: fold([name,group ? '' : other?.profile?.username].join(' ')), photo: group ? chat.avatar_url : other?.profile?.avatar_url }), group, chat: chat.id };
    people.set(id, person);
    recent.push(person);
  }
  const ordered = Array.from(new Set([...recent,...people.values()]));
  const terms = words(query.replace(/^@/, ''));
  const suggestion = !query && !match && suggested ? people.get(suggested) : undefined;
  const frequency = new Map<string, number>();
  for (const order of history) {
    if (!user || order.status !== 'paid') continue;
    const id = order.seller_id === user.id ? order.buyer_id : order.buyer_id === user.id ? order.seller_id : undefined;
    if (id) frequency.set(id, (frequency.get(id) || 0) + 1);
  }
  const results = ordered.filter(p => p !== suggestion && (match ? match.includes(p.id) : terms.every(t => p.search.includes(t))))
    .sort((a,b) => Number(!!b.favorite) - Number(!!a.favorite) || (frequency.get(b.id) || 0) - (frequency.get(a.id) || 0));
  function change(value: string) {
    setQuery(value); setMatch(null); setLimit(6); setNotice(''); setFailed(false);
  }
  async function lookup() {
    const phone = normalizePhone(query);
    if (!phone) return;
    setBusy(true); setNotice('');
    try {
      const data = await phoneDirectory('search', { phone });
      setMatch((data.profiles || []).map((p: {id:string}) => p.id));
    } catch { setNotice('Não foi possível pesquisar o número.'); }
    finally { setBusy(false); }
  }
  async function select(person: Person) {
    if (busy || !user || blocked.has(person.id)) return;
    if (person.group && !window.confirm('Partilhar com todos os membros de «' + person.name + '»?')) return;
    setBusy(true); setFailed(false);
    try {
      let chat = person.chat;
      if (!chat) {
        const result = await createChatConversation([person.id]);
        if (!result.data || result.error) throw new Error();
        chat = result.data.id;
      }
      navigate('/chat/' + chat + (shareId ? '?shareOrder=' + encodeURIComponent(shareId) : '?requestPayment=1'));
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  function row(p: Person) {
    return <Button type="button" variant="outline" key={p.id} disabled={busy}
      className="h-auto min-w-0 justify-start gap-3 py-2" onClick={() => void select(p)}>
      {p.photo && <img alt="" className="size-9 rounded-full object-cover" src={p.photo} />}
      <span className="min-w-0 text-left"><span className="block truncate">{p.favorite && '★ '}{p.name}</span>
      <small className="block truncate text-muted-foreground">{p.group ? 'Grupo · todos os membros' : p.alias ? '@' + p.alias : '…' + p.id.slice(-6)}</small></span>
    </Button>;
  }
  if (loading) return <p>{copy.loading}</p>;
  if (error) return <p role="alert">{copy.error}</p>;
  return <div className="grid grid-cols-1 min-w-0 gap-2">
    {suggestion && <><p className="text-sm font-medium">Participante do pagamento</p>{row(suggestion)}</>}
    <div className="flex gap-2">
      <Input type="search" aria-label="Pesquisar destinatário" disabled={busy} value={query}
        placeholder={shareId ? 'Nome, @utilizador ou grupo' : 'Nome ou @utilizador'} onChange={e => change(e.target.value)} />
      <Button type="button" variant="outline" disabled={busy} onClick={() => { change(''); setScan(!scan); }}>{scan ? 'Fechar' : 'QR'}</Button>
    </div>
    {scan && <ScanPayment profile onScan={id => { change(''); setScan(false); setMatch([id]); }} />}
    {!scan && <>
      {phoneAccessEnabled && normalizePhone(query) && <Button disabled={busy} onClick={() => void lookup()}>Pesquisar número autorizado</Button>}
      {match && <Button variant="ghost" onClick={() => change('')}>Limpar filtro</Button>}
      <p className="text-xs text-muted-foreground">{query || match ? 'Resultados' : 'Favoritos, frequentes e recentes'} · Pode ditar o nome pelo teclado.</p>
      {(failed || notice) && <p role="alert">{notice || copy.error}</p>}
      {!results.length && !suggestion && <p role="status">{query || match ? 'Nenhum destinatário disponível nas suas relações.' : copy.empty}</p>}
      <div className="grid grid-cols-1 max-h-[36dvh] min-w-0 gap-2 overflow-y-auto">
        {results.slice(0,limit).map(row)}
        {results.length > limit && <Button variant="ghost" onClick={() => setLimit(limit + 20)}>Ver mais</Button>}
      </div>
      {shareId && <small>Confirme o envio na conversa.</small>}
    </>}
  </div>;
}

export function ReceiveOptions({ onCreated, initialSplit = false }: { initialSplit?: boolean; onCreated: (id: string) => Promise<void> }) {
  const copy = useReceiveLabels();
  const [mode, setMode] = useState<'contact' | 'qr' | 'split'>(initialSplit ? 'split' : undefined);
  if (mode === 'split') return <SplitBill onShare={id => void onCreated(id)} />;
  if (mode === 'contact') return <ContactPicker />;
  if (mode === 'qr') return <RequestPayment onCreated={onCreated} />;
  return <div className="grid gap-3"><Button onClick={() => setMode('contact')}>{copy.contact}</Button>
    <Button variant="outline" onClick={() => setMode('qr')}>{copy.qr}</Button>
    <Button variant="outline" onClick={() => setMode('split')}>Dividir a conta</Button></div>;
}
