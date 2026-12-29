import { TapPanel, tapPilot } from '@/features/payment-point/TapPanel';
import { KumosiScene, type Scene } from './KumosiScene';
import { kumosiCopy } from './copy';
import { AccessGate, exchange } from './Access';
import { Bluetooth, MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AfroCard, type CardVariant } from '@/features/afro-card/AfroCard';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '@/hooks/useAuth';
import { useContacts } from '@/hooks/useContacts';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { cardUrl } from '@/features/papos/card-nfc';
import { hasKumosi, kumosi, tokenFromLink, validToken, type NearbyEvent } from './bridge';

type Card = { token: string; variant: string; state: string };
type Peer = { id: string; display_name: string | null; username: string | null; token: string };
async function rpc<T>(op: string, token: string | null = null): Promise<T> {
  const { data, error } = await supabase.rpc('afro_card_action' as never, { op, ref_id: token, style_id: 'personal' } as never);
  if (error) throw error;
  return data as T;
}
export default function Kumosi() {
  const { user } = useAuth();
  return <AccessGate key={user?.id || 'signed-out'}><KumosiBody /></AccessGate>;
}
function KumosiBody() {
  useUiLocale();
  const copy=kumosiCopy();
  const { user, profile } = useAuth();
  const { friendRequests, contacts, sendFriendRequest, acceptFriendRequest, rejectFriendRequest, refresh: refreshContacts, refreshRequests } = useContacts();
  const [cards, setCards] = useState<Card[]>([]);
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState('idle');
  const autoPilot = import.meta.env.VITE_KUMOSI_PILOT === '1';
  const auto = useRef(false);
  const [radioReady, setRadioReady] = useState(false);
  const [devices, setDevices] = useState<string[]>([]);
  const [peer, setPeer] = useState<Peer | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [link, setLink] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [joined, setJoined] = useState(false);
  const epoch = useRef(0), mounted = useRef(true), running = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>();
  const selectedCard = cards.find(c => c.token === selected && c.state === 'active');
  const activeCards = cards.filter(c => c.state === 'active');
  async function stop() {
    epoch.current++; running.current = false; auto.current = false; setRadioReady(false); clearTimeout(timer.current);
    if (hasKumosi()) await kumosi.stop().catch(() => undefined);
    await exchange('stop').catch(() => undefined);
    if (mounted.current) { setMode('idle'); setBusy(false); }
  }
  async function refresh() {
    const rows = await rpc<Card[]>('list');
    if (!mounted.current) return;
    setCards(rows); setSelected(prev => rows.some(c => c.token === prev && c.state === 'active') ? prev : rows.find(c => c.state === 'active')?.token || ''); setLoaded(true);
  }
  async function resolve(token: string) {
    if (!validToken(token)) return;
    if (!auto.current) await stop(); const seq = epoch.current;
    setBusy(true); setPeer(null); setSent(false); setResolving(true);
    try {
      const id = await exchange('resolve', token);
      if (!id || id === user?.id) throw new Error('unavailable');
      const { data, error } = await supabase.from('public_profiles').select('id,display_name,username').eq('id', id).maybeSingle();
      if (error || !data) throw new Error('unavailable');
      if (seq === epoch.current && mounted.current) { setPeer({ ...data, token }); setDevices([]); setNotice('Confirme o nome e o @utilizador no outro telefone.'); }
    } catch { if (seq === epoch.current && mounted.current) { if (auto.current) await stop(); setNotice('Não foi possível verificar o cartão. Verifique a Internet ou tente outro cartão activo.'); } }
    finally { if (mounted.current) setResolving(false); if (seq === epoch.current && mounted.current) setBusy(false); }
  }
  const receive = useRef<(e: NearbyEvent) => void>(() => undefined);
  receive.current = e => {
    if (!mounted.current || !running.current) return;
    if (e.kind === 'found' && e.id) setDevices(prev => prev.includes(e.id!) || prev.length >= 20 ? prev : [...prev, e.id!]);
    if (e.kind === 'token' && validToken(e.token)) void resolve(e.token);
    if (e.kind === 'error') { void stop(); setNotice('Bluetooth indisponível. Verifique as permissões ou utilize o QR.'); }
    if (e.kind === 'state' && e.state === 'stopped') { void stop(); setNotice('Descoberta terminada. Pode iniciar novamente.'); }
    if (e.kind === 'state' && e.state === 'ready') { setRadioReady(true); setNotice('Bluetooth pronto. Mantenha este ecrã aberto.'); }
  };
  useEffect(() => {
    mounted.current = true;
    let disposed = false; let listener: { remove(): Promise<void> } | undefined;
    if (hasKumosi()) void kumosi.addListener('nearby', e => receive.current(e)).then(h => { if (disposed) void h.remove(); else listener = h; });
    void refresh().catch(() => { if (!disposed) setNotice('Não foi possível carregar os cartões. Tente novamente.'); });
    const hidden = () => { if (document.visibilityState === 'hidden') void stop(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { disposed = true; mounted.current = false; void stop(); void listener?.remove(); document.removeEventListener('visibilitychange', hidden); };
  }, [user?.id]);
  async function start(next: 'host' | 'scan' | 'auto') {
    if (busy || !hasKumosi()) return;
    await stop(); const seq = epoch.current;
    auto.current = next === 'auto';
    setBusy(true); setDevices([]); setPeer(null); setNotice('A preparar Bluetooth…');
    try {
      await exchange('check');
      const sessionToken = next !== 'scan' && selectedCard ? await exchange('host', selectedCard.token) : undefined;
      if (next !== 'scan' && !sessionToken) throw new Error('inactive');
      if (seq !== epoch.current || !mounted.current) return;
      running.current = true;
      await kumosi.start({ mode: next, token: sessionToken });
      if (seq !== epoch.current || !mounted.current) { void kumosi.stop().catch(() => undefined); return; }
      setMode(next); timer.current = setTimeout(() => { void stop(); setNotice('Os dois minutos terminaram.'); }, 120000);
    } catch { if (seq === epoch.current && mounted.current) { void stop(); setNotice('Não foi possível iniciar. Verifique Bluetooth, permissões e ligação à Internet.'); } }
    finally { if (mounted.current && seq === epoch.current) setBusy(false); }
  }
  async function action(fn: () => Promise<{ error: unknown }>, success: string) {
    if (busy) return; setBusy(true);
    try { const result = await fn(); if (result.error) throw result.error; if (mounted.current) setNotice(success); }
    catch { if (mounted.current) setNotice('Operação não confirmada. Consulte os pedidos de contacto.'); }
    finally { if (mounted.current) setBusy(false); }
  }
  const incoming = friendRequests.filter(r => r.receiver_id === user?.id && r.status === 'pending');
  const already = !!peer && contacts.some(c => c.contact_user_id === peer.id);
  const waiting = sent && !!peer && !already;
  const scene: Scene | null = joined || (sent && already) ? 'connected' : waiting ? 'sent' : resolving ? 'reading'
    : (mode === 'scan' || mode === 'auto') ? (busy ? 'reading' : 'searching') : mode === 'host' ? 'hosting' : null;
  // The other phone acts on the server only, so look for its request or its acceptance while this screen is in use.
  const poll = useRef<() => void>(() => undefined);
  poll.current = () => { if (document.visibilityState === 'visible') { if (waiting) void refreshContacts?.(); void refreshRequests?.(); } };
  const listening = waiting || mode === 'host' || mode === 'auto';
  useEffect(() => {
    if (!listening) return;
    const every = setInterval(() => poll.current(), 4000), limit = setTimeout(() => clearInterval(every), 180000);
    return () => { clearInterval(every); clearTimeout(limit); };
  }, [listening]);
  useEffect(() => { if (mode !== 'idle' || resolving) setJoined(false); }, [mode, resolving]);
  useEffect(() => { if (sent && already) setNotice('Contacto aceite.'); }, [sent, already]);
  const sceneBox = useRef<HTMLDivElement>(null), peerBox = useRef<HTMLElement>(null);
  const reveal = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'center',
    behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  useEffect(() => { if (scene) reveal(sceneBox.current); }, [scene]);
  useEffect(() => { if (peer) reveal(peerBox.current); }, [peer]);
  return <main className="safe-top safe-bottom mx-auto max-w-lg p-5 space-y-5">
    <Link to="/profile" className="text-sm underline">{uiText('Voltar ao perfil')}</Link>

    <p className="text-sm text-muted-foreground">{autoPilot ? <>{uiText('Ligar por perto')} · {uiText('Mostrar por Bluetooth')} + {uiText('Procurar por perto')}. {uiText('Confirme o nome e o @utilizador no outro telefone.')}</> : uiText('Uma pessoa mostra o cartão e a outra procura. Confirmem os perfis e aceitem o contacto nos dois aparelhos. É necessária Internet. Nenhum contacto é adicionado por aproximação automática.')}</p>
    <section className="rounded-2xl border p-4 space-y-3">
      <h2 className="font-semibold">{uiText('O meu cartão')}</h2>
      {!loaded ? <Button onClick={() => void refresh().catch(() => setNotice('Não foi possível carregar os cartões.'))}>{uiText('Tentar novamente')}</Button> : activeCards.length === 0 ? <><p>{uiText('Precisa de um cartão activo para partilhar o perfil.')}</p><Button asChild><Link to="/profile">{uiText('Gerir cartões')}</Link></Button></> : <>
        <select aria-label={uiText('Modelo de cartão')} disabled={mode !== 'idle' || busy} value={selected} onChange={e => setSelected(e.target.value)} className="w-full rounded border bg-background p-3">{activeCards.map(c => <option key={c.token} value={c.token}>{copy[({ personal: 'Pessoal', business: 'Empresarial', institution: 'Institucional' } as Record<string,string>)[c.variant] || c.variant]}</option>)}</select>
        {selectedCard && <AfroCard side="front" variant={selectedCard.variant as CardVariant} name={profile?.display_name || profile?.username || ''} live={mode === 'host' || mode === 'auto'}
          label={`AFROFINTEK CARD · ${copy[({ personal: 'Pessoal', business: 'Empresarial', institution: 'Institucional' } as Record<string,string>)[selectedCard.variant]] || selectedCard.variant}`} />}
        {selectedCard && <div className="relative bg-white p-3 w-fit mx-auto rounded-xl border"><QRCodeSVG value={cardUrl(selectedCard.token)} size={190} includeMargin /></div>}
        <p className="text-xs">{uiText('Quem guardar esta ligação pode consultar o perfil após iniciar sessão. Pode suspender ou revogar o cartão no perfil.')}</p>
      </>}
      {hasKumosi() ? <div className="grid gap-2">{autoPilot && <Button disabled={busy || !selectedCard || mode !== 'idle'} onClick={() => void start('auto')}><Bluetooth aria-hidden="true"/>{uiText('Ligar por perto')}</Button>}<Button disabled={busy || !selectedCard || mode !== 'idle'} onClick={() => void start('host')}><Bluetooth aria-hidden="true"/>{uiText('Mostrar por Bluetooth')}</Button><Button variant="outline" className="kumosi-outline" disabled={busy || mode !== 'idle'} onClick={() => void start('scan')}><MapPin aria-hidden="true"/>{uiText('Procurar por perto')}</Button></div> : <p>{uiText('Esta versão não tem Bluetooth KUMOSI. Use a câmara do outro telefone para ler o QR ou partilhe a ligação do cartão.')}</p>}
      {(mode !== 'idle' || running.current) && <Button variant="outline" className="kumosi-outline" onClick={() => void stop()}>{uiText('Parar')}</Button>}
    </section>
    {tapPilot && mode==='host' && <TapPanel mode="nearby" key={user?.id}/>}
    {tapPilot && peer && <TapPanel mode="resolve" key={peer.token} peer={peer.token}/>}
    {scene && <div ref={sceneBox}><KumosiScene scene={scene} found={devices.length} /></div>}
    <p role="status" className="text-sm">{copy[notice] || notice}</p>
    {mode === 'auto' && <p role="status">{radioReady ? uiText('Mostrar por Bluetooth') + ' · ' + uiText('Procurar por perto') : uiText('A preparar Bluetooth…')}</p>}
    {(mode === 'scan' || mode === 'auto') && !peer && <section className="space-y-2"><h2>{uiText('Aparelhos encontrados')}</h2>{devices.length === 0 && <p>{uiText('À procura… Mantenha os dois aparelhos desbloqueados.')}</p>}{devices.map((id,i) => <Button key={id} disabled={busy || !radioReady} variant="outline" className="kumosi-outline w-full" onClick={() => { setBusy(true); setNotice('A ler o cartão…'); void kumosi.connect({ id }).catch(() => { void stop(); setNotice('Não foi possível ler. Tente novamente.'); }); }}>{uiText('Ver cartão')} {i+1}</Button>)}</section>}
    {peer && <section ref={peerBox} className="rounded-2xl border p-4 space-y-3"><div className="kumosi-arrive" key={peer.token}><AfroCard side="front" name={peer.display_name || peer.username || ''} label={`AFROFINTEK CARD · @${peer.username}`} /><i className="kumosi-sheen" aria-hidden="true" /></div><h2 className="font-bold">{peer.display_name}</h2><p>@{peer.username}</p><p>{uiText('É a pessoa com quem quer ligar-se?')}</p>{already ? <p>{uiText('Já são contactos.')}</p> : sent ? <p>{uiText('Pedido enviado. A outra pessoa deve aceitar.')}</p> : <Button disabled={busy} onClick={() => void action(async () => {
      await exchange('request', peer.token); if (mounted.current) setSent(true); return {error:null};
    }, 'Pedido enviado. Aguarde a aceitação.')}>{uiText('Confirmar e pedir contacto')}</Button>}<Button variant="outline" className="kumosi-outline" onClick={() => { setPeer(null); if (auto.current) void stop(); }}>{uiText('Fechar')}</Button></section>}
    {incoming.length > 0 && <section className="space-y-3"><h2 className="font-semibold">{uiText('Pedidos recebidos')}</h2><p className="text-xs">{uiText('Confirme quem está à sua frente. Esta lista inclui também pedidos recebidos por outras vias.')}</p>{incoming.map(r => <div key={r.id} className="rounded-xl border p-3 space-y-2"><p>{r.sender_profile?.display_name || uiText('Utilizador')} · @{r.sender_profile?.username}</p><div className="flex gap-2"><Button disabled={busy} onClick={() => void action(async () => { const result = await acceptFriendRequest(r.id); if (!result.error) { await stop(); if (mounted.current) { setPeer(null); setJoined(true); } } return result; }, 'Contacto aceite.')}>{uiText('Aceitar contacto')}</Button><Button variant="outline" className="kumosi-outline" disabled={busy} onClick={() => void action(() => rejectFriendRequest(r.id), 'Pedido recusado.')}>{uiText('Recusar')}</Button></div></div>)}</section>}
    <details><summary>{uiText('Recebi uma ligação')}</summary><label className="block mt-3">{uiText('Ligação do cartão')}<input className="block w-full rounded border bg-background p-2" value={link} onChange={e => setLink(e.target.value)} /></label><Button disabled={busy} onClick={() => { const token = tokenFromLink(link); if (token) window.location.assign(cardUrl(token)); else setNotice('Ligação de cartão inválida.'); }}>{uiText('Abrir cartão')}</Button></details>
    <Button asChild variant="outline" className="kumosi-outline"><Link to="/contacts">{uiText('Ver contactos')}</Link></Button>
  </main>;
}
