import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { buildInviteUrl } from '@/lib/referral';
import { Button } from '@/components/ui/button';

type Ticket = { state: 'used'|'ready'|'expired'; code: string|null; expires: string };
type Pack = { tickets: Ticket[]; venue: 'reserved'; room: string|null };
const storage = 'ci27-pending';
const valid = /^[a-f0-9]{64}\.[0-9]{10}\.[a-f0-9]{64}$/;
export function guestProof(hash: string) {
  const proof = new URLSearchParams(hash.slice(1)).get('gc') || '';
  return valid.test(proof) ? proof : null;
}
export function rememberGuestProof(proof: string|null) {
  try {
    if (proof) sessionStorage.setItem(storage,proof);
    else sessionStorage.removeItem(storage);
  } catch { /* Retry from the original Guest Check if session storage is off. */ }
}
function pending() {
  try {
    const proof = sessionStorage.getItem(storage);
    if (proof && valid.test(proof) && Number(proof.split('.')[1])*1000 > Date.now()) return proof;
  } catch { /* no pending request */ }
  return null;
}
async function receive(proof: string|null,open: boolean) {
  const client = supabase as unknown as {
    rpc: (name:'ci27_receive',args:{p_proof:string|null;p_open:boolean}) => Promise<{data:Pack|null;error:unknown}>;
  };
  const { data, error } = await client.rpc('ci27_receive',{p_proof:proof,p_open:open});
  if (error) throw error;
  if (!data || data.tickets?.length !== 5 || data.venue !== 'reserved') throw Error();
  if (proof && proof===pending()) rememberGuestProof(null);
  return data;
}

// If sign-in needed a retry, complete once an authenticated session exists.
// Never put the envelope, links or recovery code in a redirect or localStorage.
export function ResumeReveillon() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const uid = user?.id;
  useEffect(()=>{
    if (!uid || /^\/(convite-confianca|reveillon)\/?$/.test(pathname)) return;
    const proof = pending();
    if (proof) void receive(proof,false).catch(()=>{ /* user can retry on /reveillon */ });
  },[uid,pathname]);
  return null;
}

function explain(error:unknown) {
  const code=(error as {message?:string}|null)?.message;
  switch(code){
    case 'guest_check_required': return 'Falta associar o Guest Check a esta conta. No mesmo separador, abre o Guest Check, mostra a referência à recepção e toca em «Verificar confirmação». Depois escolhe a opção para quem já tem conta.';
    case 'different_guest': return 'Esta conta já está associada a outro convite. Confirma a conta com a recepção.';
    case 'another_live_room': return 'Já tens uma sala aberta. Encerra-a no MOKUBICO e tenta novamente.';
    case 'event_unavailable': return 'A campanha não está disponível para esta conta. Confirma com a recepção.';
    case 'quota_unavailable': case 'incomplete_batch': return 'A recepção precisa de verificar os teus acessos. Não cries outra conta.';
    default: return 'Não foi possível concluir o pedido. Verifica a ligação à Internet e tenta novamente.';
  }
}

export default function Reveillon({proof,embedded=false,saved=true}:{
  proof?:string|null;embedded?:boolean;saved?:boolean
}) {
  const {user} = useAuth();
  const uid = user?.id;
  const {search} = useLocation();
  const direct = !embedded && (search === '?sala=1' || (!!proof && search === '?lang=pt&sala=1'));
  const [pack,setPack]=useState<{uid:string;data:Pack}|null>(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [attempt,retry]=useState(0);
  const data=pack && pack.uid===uid ? pack.data : null;
  useEffect(()=>{
    if (!uid) return;
    let active=true;
    setPack(null);setBusy(true);setMessage('A consultar os teus acessos…');
    if (direct) {
      setMessage('A abrir a tua sala do Réveillon…');
      // Defer one microtask so a cancelled StrictMode mount cannot open twice.
      void Promise.resolve().then(async()=>{
        if (!active) return;
        if ((await supabase.auth.getSession()).data.session?.user.id!==uid || !active) throw Error();
        const confirmation=proof || pending();
        if (confirmation) {
          // Keep activation even if the room is temporarily unavailable.
          await receive(confirmation,false);
          if (!active || (await supabase.auth.getSession()).data.session?.user.id!==uid) return;
          if (!active) return;
        }
        const result = await receive(null,true);
        if (!active) return;
        if ((await supabase.auth.getSession()).data.session?.user.id!==uid || !active) throw Error();
        if (!result.room || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(result.room)) throw Error();
        window.location.replace('/mokubico/conversa/'+result.room);
      }).catch(error=>{
        if (active) setMessage(explain(error));
      }).finally(()=>{if(active) setBusy(false);});
      return ()=>{active=false;};
    }
    void receive(proof || pending(),false).then(result=>{
      if (active) { setPack({uid,data:result});setMessage(''); }
    }).catch(error=>{
      if (active) setMessage(explain(error));
    }).finally(()=>{if(active) setBusy(false);});
    return ()=>{active=false;};
  },[uid,proof,attempt,direct]);
  async function enter() {
    if (!uid || busy) return;
    setBusy(true);
    try {
      const result=await receive(null,true);
      if (!result.room || !/^[a-f0-9-]{36}$/.test(result.room)) throw Error();
      if ((await supabase.auth.getSession()).data.session?.user.id!==uid) return;
      window.location.assign('/mokubico/conversa/'+result.room);
    } catch {
      setMessage('Não foi possível abrir a sala. Verifica se tens outra chamada em curso e tenta novamente.');
    } finally { setBusy(false); }
  }
  async function share(code:string) {
    const url=buildInviteUrl(code);
    try {
      if (navigator.share) {
        await navigator.share({title:'Réveillon 2027',text:'Vem brindar comigo no MOKUBICO. A chamada poderá ser projectada no salão. Este acesso digital não dá entrada na festa.',url});
      } else {
        await navigator.clipboard.writeText(url);
        setMessage('Ligação copiada. Envia-a a uma só pessoa.');
      }
    } catch (error) {
      if ((error as Error)?.name!=='AbortError') setMessage('Selecciona a ligação abaixo para a copiar.');
    }
  }
  return <section className="mx-auto max-w-lg space-y-4 rounded-2xl border p-5">
    <h2 className="text-xl font-semibold">Réveillon 2027 · MOKUBICO</h2>
    <p role="status" className="text-sm">{message}</p>
    {!embedded && !busy && !data && <p><Button asChild><a href={direct?'https://events.afrofintek.com/checkin/?sala=1':'https://events.afrofintek.com/checkin/'} rel="noreferrer">Abrir Guest Check</a></Button>{direct && <> · <Link to="/reveillon" className="underline">Consultar os meus acessos</Link></>}</p>}
    {!data && uid && !busy && <Button type="button" onClick={()=>retry(n=>n+1)}>Tentar novamente</Button>}
    {data && <><p>Os teus cinco acessos digitais estão disponíveis. Cada ligação serve para uma pessoa e não dá entrada na festa.</p>
      <p className="text-sm">O sexto acesso pertence à equipa de projecção. A chamada poderá aparecer na tela do salão. Entras com a câmara e o microfone desligados.</p>
      {!saved ? <p>Guarda primeiro o código de recuperação da tua conta.</p> : data.tickets.map((t,index)=>
        <div key={index} className="space-y-2 border-t pt-3">
          <strong>Acesso {index+1}</strong>
          {t.code && Date.parse(t.expires)>Date.now() ? <>
            <input aria-label={'Ligação '+(index+1)} className="w-full rounded-lg border bg-background p-2 text-sm" readOnly value={buildInviteUrl(t.code)} onFocus={e=>e.target.select()} />
            <Button type="button" variant="outline" onClick={()=>void share(t.code!)}>Partilhar acesso {index+1}</Button>
          </> : <p>{t.state==='used'?'Utilizado':'Expirado'}</p>}
        </div>)}
      {embedded ? <p>Depois de configurares o perfil, volta a esta página através do Guest Check para abrir a sala.</p> :
        <><p>Quando chegar a hora, entra na sala para chamar quem já se inscreveu. Volta a entrar por aqui para incluir quem se inscrever mais tarde.</p>
        <Button type="button" disabled={busy} onClick={()=>void enter()}>{data.room?'Voltar à sala':'Abrir a minha sala'}</Button></>}
    </>}
    {!embedded && <p><Link to="/mokubico" className="underline">Voltar ao MOKUBICO</Link></p>}
  </section>;
}
