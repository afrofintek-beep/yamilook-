import {useEffect, useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {supabase} from '@/integrations/supabase/client';
import {Button} from '@/components/ui/button';
import type {TrustedInviteLanguage} from '@/features/trusted-invites/api';

const copy = {
  pt:['Um QR partilhado. Entrada durante 30 minutos e acesso por 24 horas, sem consumir convites individuais.','Gerar QR do evento','Evento ainda não configurado.','Encerrar evento','Encerrar o acesso de todos os participantes?','Entradas encerradas','Tentar novamente','Entradas até'],
  en:['One shared QR. Admission for 30 minutes and access for 24 hours, without using individual invitations.','Create event QR','Event not configured yet.','Close event','End access for everyone?','Admission closed','Retry','Admission until'],
  fr:['Un QR partagé. Entrée pendant 30 minutes et accès pendant 24 heures, sans utiliser les invitations individuelles.','Créer le QR','Événement non configuré.','Clôturer','Fermer l’accès à tous les participants ?','Entrées fermées','Réessayer','Entrée avant']
};
type State = {status:'ready'|'open'|'full'|'closed'; url?:string; until?:string; count:number; capacity:number};
export function EventInvite({language}:{language:TrustedInviteLanguage}) {
  const t=copy[language];
  const [event,setEvent]=useState<State>();
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let live=true;
    async function refresh(){
      try{
        const {data,error}=await supabase.functions.invoke('event-invitations',{body:{action:'status'}});
        if(error || !data?.status) throw Error();
        if(live){setEvent(data);setError(false)}
      } catch {if(live){setEvent(undefined);setError(true)}}
      finally{if(live)setBusy(false)}
    }
    void refresh();
    return ()=>{live=false};
  },[]);
  async function change(action:'issue'|'close'|'status'){
    if(busy || (action==='close'&&!window.confirm(t[4])))return;
    setBusy(true);
    try{
      const {data,error}=await supabase.functions.invoke('event-invitations',{body:{action}});
      if(error||!data?.status)throw Error();
      setEvent(data);setError(false);
    }catch{setError(true);setEvent(undefined)}
    finally{setBusy(false)}
  }
  useEffect(()=>{
    if(event?.status!=='open'||busy)return;
    const timer=setTimeout(()=>void change('status'),15000);
    return ()=>clearTimeout(timer);
  },[event,busy]);
  return <section className="space-y-4">
    <p className="text-sm">{t[0]}</p>
    {busy&&!event&&<p role="status">…</p>}
    {error&&<><p role="status">{t[2]}</p><Button type="button" disabled={busy} onClick={()=>void change('status')}>{t[6]}</Button></>}
    {event?.status==='ready'&&<Button type="button" disabled={busy} onClick={()=>void change('issue')}>{t[1]}</Button>}
    {event?.status==='open'&&event.url&&event.until&&Date.parse(event.until)>Date.now()&&<>
      <QRCodeSVG className="mx-auto h-auto max-w-full" marginSize={4} size={320} value={event.url}/>
      <p>{t[7]} {new Date(event.until).toLocaleTimeString(language)} · {event.count}/{event.capacity}</p>
    </>}
    {(event?.status==='full'||event?.status==='closed')&&<p>{t[5]}</p>}
    {(event?.status==='open'||event?.status==='full')&&<Button variant="outline" type="button" disabled={busy} onClick={()=>void change('close')}>{t[3]}</Button>}
  </section>;
}
