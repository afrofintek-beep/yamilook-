import {useState} from 'react';
import {supabase} from '@/integrations/supabase/client';
import {buildInviteUrl} from '@/lib/referral';
import {Button} from '@/components/ui/button';

type Ticket={code:string|null;state:'pending'|'used'|'expired';expires_at:string};
export default function BenvindoFive(){
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function accept(){
    if(busy)return;
    setBusy(true);
    try {
      const client=supabase as unknown as {rpc:(name:'benvindo_2027_five')=>Promise<{data:Ticket[]|null;error:unknown}>};
      const {data,error}=await client.rpc('benvindo_2027_five');
      if(error||!Array.isArray(data)||data.length!==5)throw Error();
      setTickets(data);setMessage('Partilha cada ligação com uma só pessoa.');
    }catch{setMessage('Não foi possível obter os cinco convites. Verifica a tua inscrição junto da organização. Podes repetir sem duplicar convites.');}
    finally{setBusy(false);}
  }
  async function send(code:string){
    const url=buildInviteUrl(code);
    try{
      if(navigator.share) await navigator.share({text:'Benvindo 2027! Inscreve-te na YAMILOOK para celebrarmos no MOKUBICO. Este convite é apenas digital.',url});
      else {await navigator.clipboard.writeText(url);setMessage('Ligação copiada.');}
    }catch{setMessage('Partilha interrompida. Podes copiar a ligação.');}
  }
  return <main className="h-screen-safe overflow-auto safe-top p-6 space-y-4">
    <h1 className="text-2xl font-bold">Benvindo 2027</h1>
    <p>Cinco convites pessoais para a YAMILOOK. A tua presença na festa não depende desta escolha. Ninguém recebe mensagens automaticamente.</p>
    {!tickets.length&&<div className="flex flex-wrap gap-3"><Button disabled={busy} onClick={accept}>{busy?'A preparar…':'Aceitar e receber os 5 convites'}</Button>
    <Button variant="outline" disabled={busy} onClick={()=>window.location.assign('https://events.afrofintek.com/#programa')}>Não, obrigado</Button></div>}
    <p role="status">{message}</p>
    {tickets.map((ticket,i)=><section className="border rounded-xl p-4 space-y-2" key={i}>
    <h2>Convite {i+1}</h2>
    {ticket.code&&new Date(ticket.expires_at).getTime()>Date.now()?<>
    <input aria-label={'Ligação '+(i+1)} className="w-full bg-background" readOnly value={buildInviteUrl(ticket.code)} onFocus={e=>e.target.select()}/>
    <Button onClick={()=>send(ticket.code!)}>Partilhar convite {i+1}</Button></>:ticket.state==='used'?'Utilizado':'Expirado'}</section>)}
    <a className="block underline" href="/feed">Voltar à YAMILOOK</a>
  </main>
}