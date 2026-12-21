import { voiceHelp } from './voice-languages';
import { splitText } from './split-copy';
import { uiText, uiLocale } from '@/i18n/ui-copy';
import { SplitBill } from './SplitBill';
import { useEffect, useRef, useState } from 'react';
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
import jsQR from 'jsqr';
import { profileId, ScanPayment } from './ScanPayment';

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
  const input = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const speech = useRef<{ abort(): void } | null>(null);
  const [listening, setListening] = useState(false);
  useEffect(() => () => { const active = speech.current; speech.current = null; active?.abort(); }, []);
  function stopVoice() {
    const active = speech.current;
    speech.current = null;
    active?.abort();
    setListening(false);
  }
  function dictate() {
    change('');
    type Engine = new () => {
      lang: string; start(): void; abort(): void;
      onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void; onend: () => void;
    };
    const browser = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine };
    const Voice = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    const fallback = () => {
      stopVoice();
      input.current?.focus();
      setNotice(splitText("Use o microfone do teclado ou escreva o nome."));
    };
    if (!Voice) return fallback();
    try {
      const engine = new Voice();
      speech.current = engine;
      engine.lang = voiceHelp(uiLocale()).tag;
      engine.onresult = event => {
        if (speech.current === engine) change(event.results[0][0].transcript.trim());
      };
      engine.onerror = () => { if (speech.current === engine) fallback(); };
      engine.onend = () => {
        if (speech.current === engine) { speech.current = null; setListening(false); }
      };
      setListening(true);
      engine.start();
    } catch { fallback(); }
  }
  async function importImage(file: File) {
    change('');
    setBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error();
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const qr = jsQR(pixels.data, pixels.width, pixels.height);
      if (!qr) throw new Error();
      setMatch([profileId(qr.data)]);
    } catch { setNotice(splitText("Não foi possível ler o QR de perfil. Escolha uma imagem nítida do QR YAMILOOK ou KOSOLOLA.")); }
    finally { URL.revokeObjectURL(url); setBusy(false); }
  }
  const people = new Map<string, Person>();
  const blocked = new Set(contacts.filter(c => c.is_blocked).map(c => c.contact_user_id));
  for (const c of contacts) {
    const id = c.contact_user_id;
    if (!user || c.user_id !== user.id || blocked.has(id) || id === user?.id) continue;
    const p = c.profile;
    people.set(id, { id, name: c.nickname || p?.display_name || p?.username || splitText("Contacto"),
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
    const name = group ? chat.name || splitText("Grupo") : other?.profile?.display_name;
    if (!name && !people.has(id)) continue;
    const person = { ...(people.get(id) || { id, name: name || splitText("Contacto"), alias: group ? undefined : other?.profile?.username, search: fold([name,group ? '' : other?.profile?.username].join(' ')), photo: group ? chat.avatar_url : other?.profile?.avatar_url }), group, chat: chat.id };
    people.set(id, person);
    recent.push(person);
  }
  const ordered = Array.from(new Set([...recent,...people.values()]));
  const terms = words(query.trim().replace(/^@/, ''));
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
    stopVoice(); setScan(false);
    setQuery(value); setMatch(null); setLimit(6); setNotice(''); setFailed(false);
    if (/^https?:/i.test(value.trim())) {
      try { setMatch([profileId(value.trim())]); }
      catch { setMatch([]); setNotice(splitText("Cole uma ligação de perfil YAMILOOK ou KOSOLOLA.")); }
    }
  }
  async function lookup() {
    const phone = normalizePhone(query);
    if (!phone) return;
    setBusy(true); setNotice('');
    try {
      const data = await phoneDirectory('search', { phone });
      setMatch((data.profiles || []).map((p: {id:string}) => p.id));
    } catch { setNotice(splitText("Não foi possível pesquisar o número.")); }
    finally { setBusy(false); }
  }
  async function select(person: Person) {
    if (busy || !user || blocked.has(person.id)) return;
    stopVoice(); setScan(false);
    if (person.group && !window.confirm(splitText("Partilhar com todos os membros de") + ' «' + person.name + '»?')) return;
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
      <small className="block truncate text-muted-foreground">{p.group ? splitText("Grupo · todos os membros") : p.alias ? '@' + p.alias : '…' + p.id.slice(-6)}</small></span>
    </Button>;
  }
  if (loading) return <p>{copy.loading}</p>;
  if (error) return <p role="alert">{copy.error}</p>;
  return <div className="grid grid-cols-1 min-w-0 gap-2">
    {suggestion && <><p className="text-sm font-medium">{splitText("Participante do pagamento")}</p>{row(suggestion)}</>}
    <Input ref={input} type="search" aria-label={splitText("Pesquisar destinatário")} disabled={busy} value={query}
      placeholder={splitText("Nome, @utilizador ou ligação")} onChange={e => change(e.target.value)} />
    <p className="text-xs text-muted-foreground">{splitText("Cole a ligação aqui")}{shareId && ' ' + splitText("ou procure um grupo")}{phoneAccessEnabled && '. ' + splitText("Aceita números autorizados")}.</p>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={busy} onClick={() => { change(''); setScan(!scan); }}>{scan ? splitText("Fechar câmara") : splitText("Ler QR")}</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={() => { stopVoice(); setScan(false); gallery.current?.click(); }}>{splitText("Importar QR")}</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={listening ? stopVoice : dictate}>{listening ? splitText("Parar ditado") : splitText("Ditar")}</Button>
      <input hidden ref={gallery} type="file" accept="image/*" onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) void importImage(file);
      }} />
    </div>
    {scan && <ScanPayment profile onScan={id => { change(''); setScan(false); setMatch([id]); }} />}
    {!scan && <>
      {phoneAccessEnabled && normalizePhone(query) && <Button disabled={busy} onClick={() => void lookup()}>{splitText("Pesquisar número autorizado")}</Button>}
      {match && <Button variant="ghost" onClick={() => change('')}>{splitText("Limpar filtro")}</Button>}
      <p className="text-xs text-muted-foreground">{query || match ? splitText("Resultados") : splitText("Favoritos, frequentes e recentes")}</p>
      {(failed || notice) && <p role="alert">{notice || copy.error}</p>}
      {!notice && !results.length && !suggestion && <p role="status">{query || match ? splitText("Nenhum destinatário disponível nas suas relações.") : copy.empty}</p>}
      <div className="grid grid-cols-1 max-h-[36dvh] min-w-0 gap-2 overflow-y-auto">
        {results.slice(0,limit).map(row)}
        {results.length > limit && <Button variant="ghost" onClick={() => setLimit(limit + 20)}>{splitText("Ver mais")}</Button>}
      </div>
      {shareId && <small>{splitText("Confirme o envio na conversa.")}</small>}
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
    <Button variant="outline" onClick={() => setMode('split')}>{uiLocale() === 'pt' ? 'Dividir a conta' : uiText('Dividir uma conta')}</Button></div>;
}
