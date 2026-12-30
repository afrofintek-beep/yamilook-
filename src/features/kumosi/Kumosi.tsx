import { TapPanel, tapPilot } from '@/features/payment-point/TapPanel';
import { KumosiScene, type Scene } from './KumosiScene';
import { proximityCopy } from './automatic-copy';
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
import { automaticKumosiEnabled, hasKumosi, kumosi, tokenFromLink, validToken, type NearbyEvent, type NearbyMode } from './bridge';

let nextRadioRun = 0;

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
  const locale = useUiLocale();
  const copy=kumosiCopy(), proximity = proximityCopy(locale);
  const automaticEnabled = automaticKumosiEnabled();
  const { user, profile } = useAuth();
  const { friendRequests, contacts, acceptFriendRequest, rejectFriendRequest, refresh: refreshContacts, refreshRequests } = useContacts();
  const [cards, setCards] = useState<Card[]>([]);
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState<NearbyMode | 'idle'>('idle');
  const [ready, setReady] = useState(false);
  const [listenerReady, setListenerReady] = useState(false);
  const [devices, setDevices] = useState<string[]>([]);
  const [peer, setPeer] = useState<Peer | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [link, setLink] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [joined, setJoined] = useState(false);
  const acting = useRef(false);
  const epoch = useRef(0), mounted = useRef(true), running = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>();
  const radioMode = useRef<NearbyMode | 'idle'>('idle');
  const runId = useRef<string | undefined>();
  const starting = useRef(false), reading = useRef(false);
  const stopQueue = useRef<Promise<void>>(Promise.resolve());
  const selectedCard = cards.find(c => c.token === selected && c.state === 'active');
  const activeCards = cards.filter(c => c.state === 'active');
  function stop() {
    epoch.current++; running.current = false; reading.current = false; radioMode.current = 'idle';
    runId.current = undefined; clearTimeout(timer.current);
    if (mounted.current) { setMode('idle'); setReady(false); setBusy(false); setDevices([]); setResolving(false); }
    // Native teardown is immediate. Serialize server teardown with future starts.
    const nativeStop = hasKumosi() ? kumosi.stop().catch(() => undefined) : Promise.resolve();
    stopQueue.current = stopQueue.current.then(async () => {
      await nativeStop;
      await exchange('stop').catch(() => undefined);
    });
    return stopQueue.current;
  }
  async function refresh() {
    const rows = await rpc<Card[]>('list');
    if (!mounted.current) return;
    setCards(rows); setSelected(prev => rows.some(c => c.token === prev && c.state === 'active') ? prev : rows.find(c => c.state === 'active')?.token || ''); setLoaded(true);
  }
  async function resolve(token: string) {
    if (!validToken(token)) return;
    const automatic = radioMode.current === 'auto';
    const previous = epoch.current;
    // Both phones may read at the same time. In auto mode keep the local
    // advertised server session valid while we resolve the remote token.
    if (!automatic) { await stop(); if (previous + 1 !== epoch.current || !mounted.current) return; }
    const seq = epoch.current;
    setBusy(true); setPeer(null); setSent(false); setResolving(true);
    try {
      const id = await exchange('resolve', token);
      if (seq !== epoch.current || !mounted.current) return;
      if (!id || id === user?.id) throw new Error('unavailable');
      const { data, error } = await supabase.from('public_profiles').select('id,display_name,username').eq('id', id).maybeSingle();
      if (error || !data) throw new Error('unavailable');
      await refreshRequests?.();
      if (seq === epoch.current && mounted.current) { setPeer({ ...data, token }); setNotice('Confirme o nome e o @utilizador no outro telefone.'); }
    } catch { if (seq === epoch.current && mounted.current) setNotice('Não foi possível verificar o cartão. Verifique a Internet ou tente outro cartão activo.'); }
    finally { if (seq === epoch.current && mounted.current) { reading.current = false; setResolving(false); setBusy(false); } }
  }
  const receive = useRef<(e: NearbyEvent) => void>(() => undefined);
  receive.current = e => {
    if (!mounted.current || !running.current || (e.runId !== undefined && e.runId !== runId.current)) return;
    if (e.kind === 'found' && e.id) setDevices(prev => prev.includes(e.id!) || prev.length >= 20 ? prev : [...prev, e.id!]);
    if (e.kind === 'token' && validToken(e.token)) { if (reading.current) { reading.current = false; void resolve(e.token); } }
    if (e.kind === 'error') { void stop(); setNotice('Bluetooth indisponível. Verifique as permissões ou utilize o QR.'); }
    if (e.kind === 'state' && e.state === 'stopped') { void stop(); setNotice('Descoberta terminada. Pode iniciar novamente.'); }
    if (e.kind === 'state' && e.state === 'ready') { setReady(true); setNotice('Bluetooth pronto. Mantenha este ecrã aberto.'); }
  };
  useEffect(() => {
    mounted.current = true;
    let disposed = false; let listener: { remove(): Promise<void> } | undefined;
    if (hasKumosi()) void kumosi.addListener('nearby', e => receive.current(e)).then(h => { if (disposed) void h.remove(); else { listener = h; setListenerReady(true); } }).catch(() => { if (!disposed) setNotice('Bluetooth indisponível. Verifique as permissões ou utilize o QR.'); });
    void refresh().catch(() => { if (!disposed) setNotice('Não foi possível carregar os cartões. Tente novamente.'); });
    const hidden = () => {
      if (document.visibilityState === 'hidden') {
        setPeer(null); setSent(false); setNotice(''); void stop();
      }
    };
    document.addEventListener('visibilitychange', hidden);
    return () => { disposed = true; mounted.current = false; void stop(); void listener?.remove(); document.removeEventListener('visibilitychange', hidden); };
  }, [user?.id]);
  async function start(next: NearbyMode) {
    if (busy || acting.current || starting.current || running.current || !listenerReady || !hasKumosi() || (next === 'auto' && !automaticEnabled)) return;
    starting.current = true;
    const cleanup = stop(); const seq = epoch.current;
    setMode(next); setReady(false); setBusy(true); setDevices([]); setPeer(null); setSent(false); setNotice('A preparar Bluetooth…');
    radioMode.current = next;
    // Bound session time from the explicit gesture, including server checks
    // and permission prompts. The server also independently expires tokens.
    timer.current = setTimeout(() => { void stop(); setNotice('Os dois minutos terminaram.'); }, 120000);
    try {
      await cleanup;
      if (seq !== epoch.current || !mounted.current) return;
      await exchange('check');
      if (seq !== epoch.current || !mounted.current) return;
      const wantsHost = next !== 'scan';
      const sessionToken = wantsHost && selectedCard ? await exchange('host', selectedCard.token) : undefined;
      if (seq !== epoch.current || !mounted.current) {
        // A host RPC may complete after Stop. No new start is admitted until cleanup.
        if (wantsHost) await exchange('stop').catch(() => undefined);
        return;
      }
      if (wantsHost && !validToken(sessionToken)) throw new Error('inactive');
      running.current = true;
      runId.current = String(++nextRadioRun);
      await kumosi.start({ mode: next, token: sessionToken, runId: runId.current });
      if (seq !== epoch.current || !mounted.current) { await kumosi.stop().catch(() => undefined); return; }
    } catch { if (seq === epoch.current && mounted.current) { void stop(); setNotice('Não foi possível iniciar. Verifique Bluetooth, permissões e ligação à Internet.'); } }
    finally { starting.current = false; if (mounted.current && seq === epoch.current) setBusy(false); }
  }
  async function action(fn: () => Promise<{ error: unknown }>, success: string) {
    if (busy || acting.current) return; acting.current = true; setBusy(true);
    try { const result = await fn(); if (result.error) throw result.error; if (mounted.current) setNotice(success); }
    catch (error) {
      const duplicate = (error as { message?: string })?.message === 'request_exists';
      if (duplicate) await Promise.all([refreshRequests?.(), refreshContacts?.()]);
      if (mounted.current) setNotice(duplicate ? 'Consulte os pedidos de contacto.' : 'Operação não confirmada. Consulte os pedidos de contacto.');
    }
    finally { acting.current = false; if (mounted.current) setBusy(false); }
  }
  const incoming = friendRequests.filter(r => r.receiver_id === user?.id && r.status === 'pending');
  const already = !!peer && contacts.some(c => c.contact_user_id === peer.id);
  const received = incoming.find(r => r.sender_id === peer?.id);
  const outgoing = !!peer && friendRequests.some(r =>
    r.status === 'pending' && r.sender_id === user?.id && r.receiver_id === peer.id);
  const waiting = !!peer && !already && !received && (sent || outgoing);
  // Remember a restored request until its response arrives, even if the
  // pending row disappears just before the contacts refresh completes.
  useEffect(() => { if (outgoing && !already && !received) setSent(true); }, [outgoing, already, received, peer]);
  // Absence from the pending list is not proof of acceptance.
  useEffect(() => {
    if (!waiting || outgoing || !user?.id || !peer) return;
    let disposed = false;
    const check = async () => {
      if (disposed || document.visibilityState !== 'visible') return;
      const { data, error } = await supabase.from('friend_requests').select('status')
        .eq('sender_id', user.id).eq('receiver_id', peer.id).maybeSingle();
      if (disposed || error || data?.status === 'pending' || data?.status === 'accepted') return;
      setSent(false); setPeer(null); setNotice('Consulte os pedidos de contacto.');
    };
    const timer = setInterval(() => void check(), 6000);
    return () => { disposed = true; clearInterval(timer); };
  }, [waiting, outgoing, user?.id, peer]);
  const otherRequests = incoming.filter(r => r.sender_id !== peer?.id);
  const scanning = mode === 'scan' || mode === 'auto';
  const scene: Scene | null = joined || (sent && already) ? 'connected' : waiting ? 'sent' : resolving ? 'reading'
    : ready && scanning ? (reading.current ? 'reading' : 'searching') : ready && mode === 'host' ? 'hosting' : null;
  // The other phone acts on the server only, so look for its request or its acceptance while this screen is in use.
  const poll = useRef<() => void>(() => undefined);
  const refreshing = useRef(false);
  poll.current = async () => {
    if (document.visibilityState !== 'visible' || refreshing.current || acting.current) return;
    refreshing.current = true;
    try {
      await Promise.all([refreshRequests?.(), waiting ? refreshContacts?.() : undefined]);
    } finally { refreshing.current = false; }
  };
  useEffect(() => {
    if (!user?.id || already || joined) return;
    const check = () => poll.current();
    const every = setInterval(check, 4000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(every); document.removeEventListener('visibilitychange', check); };
  }, [user?.id, already, joined, peer?.id, waiting]);
  useEffect(() => { if (mode !== 'idle' || resolving) setJoined(false); }, [mode, resolving]);
  useEffect(() => { if (sent && already) {
    setNotice('Contacto aceite.');
    if (running.current) void stop();
  } }, [sent, already]);
  const sceneBox = useRef<HTMLDivElement>(null), peerBox = useRef<HTMLElement>(null);
  const reveal = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'center',
    behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  useEffect(() => { if (scene) reveal(sceneBox.current); }, [scene]);
  useEffect(() => { if (peer) reveal(peerBox.current); }, [peer]);
  const statusText = notice === 'Operação não confirmada. Consulte os pedidos de contacto.' ? notice
    : already ? (sent ? 'Contacto aceite.' : 'Já são contactos.')
    : waiting ? 'Pedido enviado. Aguarde a aceitação.'
    : received ? 'Pedidos recebidos' : notice;
  const requestBox = useRef<HTMLElement>(null);
  const firstRequest = !peer && otherRequests[0]?.id;
  useEffect(() => { if (firstRequest) reveal(requestBox.current); }, [firstRequest]);
  function decision(r: (typeof incoming)[number]) {
    return <div className="flex flex-wrap gap-2">
      <Button disabled={busy} onClick={() => void action(async () => {
        const result = await acceptFriendRequest(r.id);
        if (!result.error) {
          await stop();
          if (mounted.current) { setPeer(null); setSent(false); setJoined(true); }
        }
        return result;
      }, 'Contacto aceite.')}>{uiText('Aceitar contacto')}</Button>
      <Button variant="outline" className="kumosi-outline" disabled={busy} onClick={() => void action(async () => {
        const result = await rejectFriendRequest(r.id);
        if (!result.error && mounted.current && r.sender_id === peer?.id) {
          setPeer(null); setSent(false);
        }
        return result;
      }, 'Pedido recusado.')}>{uiText('Recusar')}</Button>
    </div>;
  }
  return <main className="mx-auto max-w-lg p-5 space-y-5">
    <Link to="/profile" className="text-sm underline">{uiText('Voltar ao perfil')}</Link>

    <p className="text-sm text-muted-foreground">{automaticEnabled && hasKumosi() ? proximity.instructions : uiText('Uma pessoa mostra o cartão e a outra procura. Confirmem os perfis e aceitem o contacto nos dois aparelhos. É necessária Internet. Nenhum contacto é adicionado por aproximação automática.')}</p>
    <section className="rounded-2xl border p-4 space-y-3">
      <h2 className="font-semibold">{uiText('O meu cartão')}</h2>
      {!loaded ? <Button onClick={() => void refresh().catch(() => setNotice('Não foi possível carregar os cartões.'))}>{uiText('Tentar novamente')}</Button> : activeCards.length === 0 ? <><p>{uiText('Precisa de um cartão activo para partilhar o perfil.')}</p><Button asChild><Link to={document.documentElement.dataset.brand === "kosolola" ? "/profile" : "/afrofintek-card"}>{uiText('Gerir cartões')}</Link></Button></> : <>
        <select aria-label={uiText('Modelo de cartão')} disabled={mode !== 'idle' || busy} value={selected} onChange={e => setSelected(e.target.value)} className="w-full rounded border bg-background p-3">{activeCards.map(c => <option key={c.token} value={c.token}>{copy[({ personal: 'Pessoal', business: 'Empresarial', institution: 'Institucional' } as Record<string,string>)[c.variant] || c.variant]}</option>)}</select>
        {selectedCard && <AfroCard side="front" variant={selectedCard.variant as CardVariant} name={profile?.display_name || profile?.username || ''} live={ready && (mode === 'host' || mode === 'auto')}
          label={`AFROFINTEK CARD · ${copy[({ personal: 'Pessoal', business: 'Empresarial', institution: 'Institucional' } as Record<string,string>)[selectedCard.variant]] || selectedCard.variant}`} />}
        {selectedCard && <div className="kumosi-qr relative bg-white p-3 w-fit mx-auto rounded-xl border"><QRCodeSVG value={cardUrl(selectedCard.token)} size={190} includeMargin /></div>}
        <p className="text-xs">{uiText('Quem guardar esta ligação pode consultar o perfil após iniciar sessão. Pode suspender ou revogar o cartão no perfil.')}</p>
      </>}
      {hasKumosi() ? <div className="grid gap-2">
        {automaticEnabled && <Button className="kumosi-action" disabled={busy || !listenerReady || !selectedCard || mode !== 'idle'} onClick={() => void start('auto')}><Bluetooth aria-hidden="true"/>{uiText('Ligar por perto')}</Button>}
        <Button className={automaticEnabled ? 'kumosi-action kumosi-outline' : 'kumosi-action'} disabled={busy || !listenerReady || !selectedCard || mode !== 'idle'} onClick={() => void start('host')}><Bluetooth aria-hidden="true"/>{uiText('Mostrar por Bluetooth')}</Button>
        <Button className="kumosi-action kumosi-outline" variant="outline" disabled={busy || !listenerReady || mode !== 'idle'} onClick={() => void start('scan')}><MapPin aria-hidden="true"/>{uiText('Procurar por perto')}</Button>
      </div> : <p>{uiText('Esta versão não tem Bluetooth KUMOSI. Use a câmara do outro telefone para ler o QR ou partilhe a ligação do cartão.')}</p>}
      {mode !== 'idle' && <>
        <p className="kumosi-radio-status" role="status">{!ready ? uiText('A preparar Bluetooth…') : mode === 'auto' ? proximity.automatic : mode === 'host' ? proximity.hosting : uiText('Procurar por perto')}</p>
        <Button className="kumosi-action kumosi-outline" variant="outline" onClick={() => { void stop(); setNotice('Descoberta terminada. Pode iniciar novamente.'); }}>{uiText('Parar')}</Button>
      </>}
    </section>
    {tapPilot && mode==='host' && <TapPanel mode="nearby" key={user?.id}/>}
    {tapPilot && peer && <TapPanel mode="resolve" key={peer.token} peer={peer.token}/>}
    {scene && <div ref={sceneBox}><KumosiScene scene={scene} found={devices.length} /></div>}
    <p role="status" className="text-sm">{copy[statusText] || statusText}</p>
    {scanning && ready && <section className="space-y-2"><h2>{uiText('Aparelhos encontrados')} ({devices.length})</h2>{devices.length === 0 && <p>{uiText('À procura… Mantenha os dois aparelhos desbloqueados.')}</p>}{devices.map((id,i) => <Button key={id} disabled={busy || !!peer} variant="outline" className="w-full kumosi-action kumosi-outline" onClick={() => {
      if (!running.current || reading.current) return;
      reading.current = true; setBusy(true); setNotice('A ler o cartão…'); const seq = epoch.current;
      void kumosi.connect({ id }).catch(() => { if (running.current && seq === epoch.current) { void stop(); setNotice('Não foi possível ler. Tente novamente.'); } });
    }}>{uiText('Ver cartão')} {i+1}</Button>)}</section>}
    {peer && <section ref={peerBox} className="rounded-2xl border p-4 space-y-3"><div className="kumosi-arrive" key={peer.token}><AfroCard side="front" name={peer.display_name || peer.username || ''} label={`AFROFINTEK CARD · @${peer.username}`} /><i className="kumosi-sheen" aria-hidden="true" /></div><h2 className="font-bold">{peer.display_name}</h2><p>@{peer.username}</p>
      {already ? (sent ? <p>{uiText('Já são contactos.')}</p> : null) : received ? <>
        <p>{uiText('É a pessoa com quem quer ligar-se?')}</p>
        {decision(received)}
      </> : waiting ? <p>{uiText('Pedido enviado. A outra pessoa deve aceitar.')}</p> : <>
        <p>{uiText('É a pessoa com quem quer ligar-se?')}</p>
        <Button disabled={busy} onClick={() => void action(async () => {
          await exchange('request', peer.token);
          if (mounted.current && document.visibilityState === 'visible') setSent(true);
          return { error: null };
        }, 'Pedido enviado. Aguarde a aceitação.')}>{uiText('Confirmar e pedir contacto')}</Button>
      </>}
      <div><Button disabled={busy} variant="outline" className="kumosi-outline" onClick={() => {
        setPeer(null); setSent(false); setNotice(''); void stop();
      }}>{uiText('Fechar')}</Button></div>
    </section>}
    {otherRequests.length > 0 && <section ref={requestBox} className="space-y-3" aria-live="polite">
      <h2 className="font-semibold">{uiText('Pedidos recebidos')}</h2>
      <p className="text-xs">{uiText('Confirme quem está à sua frente. Esta lista inclui também pedidos recebidos por outras vias.')}</p>
      {otherRequests.map(r => <div key={r.id} className="rounded-xl border p-3 space-y-2">
        <p>{r.sender_profile?.display_name || uiText('Utilizador')} · @{r.sender_profile?.username}</p>
        {decision(r)}
      </div>)}
    </section>}
    <details><summary>{uiText('Recebi uma ligação')}</summary><label className="block mt-3">{uiText('Ligação do cartão')}<input className="block w-full rounded border bg-background p-2" value={link} onChange={e => setLink(e.target.value)} /></label><Button disabled={busy} onClick={() => { const token = tokenFromLink(link); if (token) window.location.assign(cardUrl(token)); else setNotice('Ligação de cartão inválida.'); }}>{uiText('Abrir cartão')}</Button></details>
    <Button asChild variant="outline"><Link to="/contacts">{uiText('Ver contactos')}</Link></Button>
  </main>;
}
