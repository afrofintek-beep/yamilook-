import { money, parseAmount } from '@/features/payment-point/api';
import { KumosiSymbol } from '@/features/kumosi/KumosiSymbol';
import { cardUrl, hasNativeCardNFC, nativeCardNFC } from './card-nfc';
import { QRCodeSVG } from 'qrcode.react';
import { useContacts } from '@/hooks/useContacts';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { Link, useLocation, Navigate, useNavigate, useParams } from 'react-router-dom';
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
type Variant = 'personal' | 'business' | 'institution';
type Card = {token:string; variant:Variant; state:'active'|'paused'};
async function cards<T>(op:string, ref_id:string|null=null, style_id:Variant|null=null):Promise<T> {
  const { data, error } = await supabase.rpc('afro_card_action' as never, {op,ref_id,style_id} as never);
  if (error) throw error;
  return data as T;
}

export default function PaposProfile() {
  const token = new URLSearchParams(useLocation().search).get('card');
  // UUIDv8 is reserved for pilot payment tags. Existing profile cards are v4.
  if (token && cardUrl(token) && token[14] === '8') return <NfcCheckout key={token} token={token} />;
  return token === null ? <ProfileBody /> : <ResolveCard key={token} token={token} />;
}

function ResolveCard({token}:{token:string}) {
  const [target,setTarget] = useState<string|null>(null);
  useEffect(() => {
    let live = true;
    cards<string|null>('resolve',token).then(id => { if(live) setTarget(id || ''); })
      .catch(() => { if(live) setTarget(''); });
    return () => { live=false; };
  },[token]);
  if (target && cardUrl(target)) return <Navigate replace to={'/profile/'+target} />;
  return <main className="safe-top p-6"><p role="status">{target===null ? uiText("A verificar cartão…") : uiText("Cartão indisponível.")}</p><Link to="/papos">KOSOLOLA</Link></main>;
}

function ProfileBody() {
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
        {own && user && person.id === user.id && <MerchantTags key={'nfc'+user.id} id={user.id} name={person.display_name || person.username || ''} />}
        {own && user && person.id === user.id && <TapCard key={user.id} id={user.id} name={person.display_name || person.username || ""} />}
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


type CardWriter = new () => {
  write(data: { records: { recordType: 'url'; data: string }[] },
    options: { overwrite: false; signal: AbortSignal }): Promise<void>;
};

function TapCard({ id, name }: { id: string; name: string }) {
  const [variant,setVariant] = useState<Variant>('personal');
  const {data,refetch,isFetching,isError} = useQuery({
    queryKey:['afro-card',id],queryFn:()=>cards<Card[]>('list'),retry:false, gcTime:0
  });
  const [changing,setChanging]=useState(false);
  const current=data?.find(c=>c.variant===variant);
  const labels={personal:uiText('Pessoal'),business:uiText('Empresarial'),institution:uiText('Institucional')};
  const {toast:notify}=useToast();
  async function change(op:string) {
    if(changing || (op==='revoke' && !window.confirm(uiText("Revogar definitivamente este cartão?")))) return;
    setChanging(true);
    try { await cards(op,current?.token || null,variant); }
    catch { notify({title:uiText("Operação não confirmada. Verifique o estado do cartão.")}); }
    finally { await refetch(); setChanging(false); }
  }
  return <section className="rounded-xl border p-3 space-y-3">
    <strong>AFROFINTEK CARD</strong>
    <Button asChild className="w-full"><Link to="/kumosi"><KumosiSymbol compact />KUMOSI · {uiText("Ligar por perto")}</Link></Button>
    <select className="w-full rounded bg-muted p-2" aria-label="AFROFINTEK CARD" disabled={changing} value={variant} onChange={e=>setVariant(e.target.value as Variant)}>
      {Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select>
    <p className="text-xs">{uiText("Modelo visual sem certificação de vínculo. A revogação bloqueia esta ligação, mas não apaga contactos nem ligações anteriores ao perfil.")}</p>
    {isError ? <Button onClick={()=>void refetch()}>{uiText("Tentar novamente")}</Button> :
      !data || changing || isFetching ? <p>{uiText("A actualizar…")}</p> : !current ?
      <Button onClick={()=>void change('issue')}>{uiText("Emitir cartão")}</Button> :
      <>
        {current.state==='active' ? <CardFace key={current.token} card={current} name={name} label={labels[variant]}/> : <p>{uiText("Cartão suspenso")}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={()=>void change(current.state==='active'?'pause':'resume')}>{current.state==='active'?uiText("Suspender"):uiText("Reactivar")}</Button>
          <Button variant="destructive" onClick={()=>void change('revoke')}>{uiText("Revogar")}</Button>
        </div>
      </>}
  </section>;
}

function CardFace({card,name,label}:{card:Card;name:string;label:string}) {
  const url = cardUrl(card.token);
  const face=useRef<SVGSVGElement>(null);
  const accent={personal:'#63e5ca',business:'#ffcf76',institution:'#9fc4ff'}[card.variant];
  const { toast } = useToast();
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [nativeAvailable, setNativeAvailable] = useState(false);
  useEffect(() => { let live = true; void hasNativeCardNFC().then(value => { if (live) setNativeAvailable(value); }); return () => { live = false; }; }, []);
  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);
  const Reader = (window as Window & { NDEFReader?: CardWriter }).NDEFReader;
  if (!url) return null;

  async function write() {
    if ((!Reader && !nativeAvailable) || active.current || !url) return;
    // Lifecycle actions unmount this face and cancel the session.
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setNotice(uiText("Aproxime um cartão NFC vazio."));
    const timer = window.setTimeout(() => controller.abort(), 30000);
    try {
      if (nativeAvailable) {
        const cancel = () => { void nativeCardNFC.cancel().catch(() => undefined); };
        controller.signal.addEventListener('abort', cancel, { once: true });
        try {
          const result = await nativeCardNFC.write({ url });
          if (!result.verified) throw new Error('NFC verification failed');
        } finally { controller.signal.removeEventListener('abort', cancel); }
      } else await new Reader!().write({ records: [{ recordType: 'url', data: url }] },
        { overwrite: false, signal: controller.signal });
      if (active.current === controller) setNotice(uiText(nativeAvailable ? "Cartão gravado e verificado." : "Perfil gravado. Leia o cartão para verificar."));
    } catch {
      if (active.current === controller) setNotice(uiText("Gravação interrompida. Use o código QR."));
    } finally {
      window.clearTimeout(timer);
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return <details className="rounded-xl border p-4" onToggle={e => {
    if (!e.currentTarget.open) active.current?.abort();
  }}>
    <summary className="cursor-pointer font-semibold">KOSOLOLA TAP · NFC / QR</summary>
    <div className="mt-4 grid gap-3">
      <svg ref={face} xmlns="http://www.w3.org/2000/svg" width="85.6mm" height="53.98mm" viewBox="0 0 856 540" className="max-w-full h-auto" fontFamily="Arial,sans-serif">
        <rect width="856" height="540" fill="#092139"/>
        <path d="M0 0H856V18H0Z" fill={accent}/>
        <text x="42" y="95" fontWeight="bold" fontSize="38" letterSpacing="4" fill="white">AFROFINTEK</text>
        <text x="42" y="150" fill={accent} fontSize="28">{label}</text>
        <text x="42" y="305" fill="white" fontSize="32">{Array.from(name).slice(0,19).join('')}</text>
        <text x="42" y="352" fill="white" fontSize="26">{Array.from(name).slice(19,39).join('')}</text>
        <text x="42" y="477" fill={accent} fontSize="23">KOSOLOLA   /   NFC   +   QR</text>
        <g transform="translate(508 120)"><QRCodeSVG value={url} size={300} level="M" includeMargin /></g>
      </svg>
      <Button disabled={!name || Array.from(name).length>39} onClick={()=>{
        if(!face.current)return;
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(face.current)],{type:'image/svg+xml'}));
        a.download='AFROFINTEK-'+card.variant+'.svg'; a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),10000);
      }}>{uiText("Exportar para impressão (SVG)")}</Button>
      <p className="text-sm">{uiText("Quem copiar esta ligação poderá consultar o perfil após iniciar sessão. O cartão não autoriza pagamentos nem revela o seu endereço AFROLOC.")}</p>
      <input readOnly value={url} aria-label="KOSOLOLA TAP URL" onFocus={e => e.target.select()} className="w-full min-w-0 bg-muted rounded p-2 text-xs" />
      {nativeAvailable || (Reader && window.isSecureContext) ? <Button type="button" onClick={() => busy ? active.current?.abort() : void write()}>
        {busy ? uiText("Cancelar") : uiText("Gravar cartão NFC vazio")}
      </Button> : <p className="text-sm">{uiText("Use o QR ou copie a ligação para um gravador NFC.")}</p>}
      {typeof navigator.share === 'function' && <Button variant="outline" onClick={async () => {
        try { await navigator.share({ title: 'KOSOLOLA TAP', url }); }
        catch (error) { if (!(error instanceof Error && error.name === 'AbortError')) toast({ title: uiText("Seleccione e copie a ligação.") }); }
      }}>{uiText("Partilhar cartão")}</Button>}
      <p role="status" className="text-sm">{notice}</p>
      <Button type="button" variant="outline" onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          toast({ title: uiText("Link copied to clipboard!") });
        } catch { toast({ title: uiText("Seleccione e copie a ligação.") }); }
      }}>{uiText("Copiar ligação")}</Button>
      <h2 className="border-t pt-3 font-semibold">{uiText("Serviços do titular")}</h2>
      <Button asChild variant="outline"><Link to="/payment-point">{uiText("MASSA · Cobranças")}</Link></Button>
      <Button asChild variant="outline"><a href="https://www.yamilook.com/afroloc/cartao" target="_blank" rel="noopener noreferrer">{uiText("LOCACCESS · Gerir acessos")}</a></Button>
    </div>
  </details>;
}

async function nfcPilot<T>(tag:string|null=null, cents:number|null=null):Promise<T> {
  const {data,error} = await supabase.rpc('massa_nfc' as never, {tag,cents} as never);
  if (error) throw new Error(error.message);
  return data as T;
}

function MerchantTags({id,name}:{id:string;name:string}) {
  const {data} = useQuery({
    queryKey:['massa-nfc',id], retry:false, gcTime:0,
    queryFn:()=>nfcPilot<{number:number;token:string}[]>()
  });
  if (!data?.length) return null;
  return <section className="space-y-3">
    <h2 className="font-bold">MASSA/KUMBU · Receber por NFC</h2>
    <p>Simulação sem valor monetário. Grave cada ligação numa etiqueta vazia diferente.</p>
    {data.map(item=><details key={item.token}>
      <summary>Cartão de teste {item.number}</summary>
      <CardFace name={name} label={'NFC · TESTE '+item.number}
        card={{token:item.token,variant:'business',state:'active'}} />
    </details>)}
  </section>;
}

function NfcCheckout({token}:{token:string}) {
  const {user}=useAuth();
  const navigate=useNavigate();
  const [value,setValue]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {data,isError}=useQuery({
    queryKey:['massa-recipient',user?.id,token], enabled:!!user, retry:false, gcTime:0,
    queryFn:()=>nfcPilot<{name:string|null;seller:string}>(token)
  });
  async function review() {
    if (!data || busy) return;
    setBusy(true);
    setError('');
    try {
      const cents=parseAmount(value);
      const id=await nfcPilot<string>(token,cents);
      navigate('/payment-point/'+id);
    } catch (e) {
      setError(e instanceof Error && e.message==='Pedido pendente'
        ? 'Já existe um pedido. Repita o mesmo valor ou aguarde cinco minutos.'
        : 'Verifique o valor e a disponibilidade do cartão.');
    } finally { setBusy(false); }
  }
  return <main className="safe-top mx-auto max-w-md space-y-4 p-6">
    <h1 className="text-xl font-bold">MASSA/KUMBU · NFC</h1>
    <p>Dinheiro simulado · Sem valor monetário</p>
    {!user ? <p>Entre na KOSOLOLA e volte a ler o cartão.</p> : isError ?
      <p role="alert">Cartão indisponível ou acesso ao piloto recusado.</p> : !data ?
      <p>A verificar cartão…</p> : <>
        <p>Confirme o comerciante antes de continuar.</p>
        <strong className="block break-words">{data.name || 'Comerciante'} · …{data.seller.slice(-6)}</strong>
        <label className="block">Valor em Kz
          <input className="block w-full rounded border bg-background p-3" inputMode="decimal"
            placeholder="0,00" value={value} disabled={busy} onChange={e=>setValue(e.target.value)} />
        </label>
        <p>Máximo {money(100000000)}. O pedido expira em cinco minutos. Autorize o débito na carteira.</p>
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy || !value} onClick={review}>Rever na carteira</Button>
      </>}
    <Link className="block" to="/papos">Cancelar</Link>
  </main>;
}
