import { KumosiSymbol } from './KumosiSymbol';
import { kumosiCopy } from './copy';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import { Clock, Check, Pause, Send } from 'lucide-react';
import './kumosi.css';
export async function access(op: string, target?: string, decision?: string) {
 const {data,error}=await supabase.rpc('kumosi_access_action' as never,{op,target,decision} as never);
 if(error) throw error; return data as any;
}
export async function exchange(op: string, ref_id?: string) {
 const {data,error}=await supabase.rpc('kumosi_exchange' as never,{op,ref_id} as never);
 if(error) throw error; return data as any;
}

export function AccessGate({children}:{children:ReactNode}) {
 const copy=kumosiCopy(); const locale=useUiLocale();
 const [status,setStatus]=useState<any>(null),[error,setError]=useState(false),[busy,setBusy]=useState(false),[rows,setRows]=useState<any[]>([]);
 const sequence=useRef(0), mounted=useRef(false), mutating=useRef(false);
 const refresh=useCallback(async()=>{
  const seq=++sequence.current;
  try {
   const result=await access('status');
   if (!result || !['none','pending','approved','denied','suspended'].includes(result.state) ||
       typeof result.allowed!=='boolean' || (result.allowed && result.state!=='approved')) throw new Error('invalid_status');
   if(mounted.current && seq===sequence.current){setStatus(result);setError(false);}
  }catch{
   if(mounted.current && seq===sequence.current){setStatus(null);setRows([]);setError(true);}
  }
 },[]);
 useEffect(()=>{
  mounted.current=true;
  const check=()=>{if(!mutating.current)void refresh();};
  const visible=()=>{if(document.visibilityState==='visible')check();};
  check();const interval=setInterval(check,15000);
  window.addEventListener('online',check);document.addEventListener('visibilitychange',visible);
  return()=>{mounted.current=false;++sequence.current;clearInterval(interval);window.removeEventListener('online',check);document.removeEventListener('visibilitychange',visible);};
 },[refresh]);
 const state=status?.state;
 const allowed=!error && status?.allowed===true && state==='approved';
 const message=error?'Não foi possível confirmar o acesso.':allowed?'Acesso autorizado':state==='approved'?'Acesso expirado':state==='pending'?'A aguardar aprovação':state==='suspended'?'Acesso suspenso':state==='denied'?'Acesso recusado':'Solicitar acesso';
 async function run(fn:()=>Promise<unknown>){
  if(mutating.current)return;
  mutating.current=true;++sequence.current;setBusy(true);
  try{await fn();await refresh();}
  catch{if(mounted.current){setStatus(null);setRows([]);setError(true);}}
  finally{mutating.current=false;if(mounted.current)setBusy(false);}
 }
 return <div className="kumosi-theme" dir={locale==='ar'?'rtl':'ltr'}>
 <div className="kumosi-scroll">
 <section className="mx-auto max-w-lg p-5 space-y-4">
 <Link to="/profile">{uiText('Voltar ao perfil')}</Link>
 <header><p>KOSOLOLA</p><KumosiSymbol/><h1 className="text-3xl font-semibold">KUMOSI</h1><p>{uiText('Ligar por perto')}</p></header>
 <p role="status" className="kumosi-status">{allowed?<Check aria-hidden="true"/>:state==='pending'?<Clock aria-hidden="true"/>:<Pause aria-hidden="true"/>}{!status&&!error?uiText("A carregar…"):copy[message]}</p>
 {!allowed&&<><p>{uiText('Sujeito à aprovação do administrador')}</p>{!error&&state==='none'&&<Button disabled={busy} onClick={()=>void run(()=>access('request'))}><Send aria-hidden="true"/>{uiText('Solicitar acesso')}</Button>}<Button variant="outline" disabled={busy} onClick={()=>void run(async()=>{})}>{uiText('Tentar novamente')}</Button></>}
 {!error&&status?.admin&&<details><summary>{uiText('Administrar acessos KUMOSI')}</summary><Button disabled={busy} onClick={()=>void run(async()=>setRows(await access('list')))}>{uiText('Actualizar pedidos')}</Button>{rows.map(row=><article key={row.user_id} className="border rounded-xl p-3 my-2"><p>{row.display_name} @{row.username}</p><p>{copy[({pending:'A aguardar aprovação',approved:'Acesso autorizado',denied:'Acesso recusado',suspended:'Acesso suspenso'} as any)[row.state]]}</p>{row.expires_at&&<time>{new Date(row.expires_at).toLocaleDateString(locale)}</time>}<div className="flex flex-wrap gap-2">{[['approved','Aprovar por 30 dias'],['denied','Recusar'],['suspended','Suspender']].map(([decision,label])=><Button key={decision} disabled={busy} onClick={()=>void run(async()=>{await access('decide',row.user_id,decision);setRows(await access('list'));})}>{copy[label]}</Button>)}</div></article>)}</details>}
 </section>{allowed&&children}
 </div></div>;
}

