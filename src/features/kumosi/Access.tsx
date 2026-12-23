import { kumosiCopy } from './copy';
import { useEffect, useState, type ReactNode } from 'react';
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
export function KumosiSymbol(){return <svg viewBox="0 0 180 100" aria-hidden="true" className="kumosi-symbol"><g fill="currentColor"><circle cx="35" cy="30" r="17"/><path d="M5 88a30 30 0 0160 0H51a16 16 0 00-32 0Z"/></g><g fill="#397d80"><circle cx="145" cy="30" r="17"/><path d="M115 88a30 30 0 0160 0h-14a16 16 0 00-32 0Z"/></g><path d="M62 17Q90 0 118 17M62 88Q90 105 118 88" stroke="#397d80" strokeWidth="8" fill="none" strokeLinecap="round"/></svg>}
export function AccessGate({children}:{children:ReactNode}) {
 const copy=kumosiCopy(); const locale=useUiLocale(); const [status,setStatus]=useState<any>(null),[error,setError]=useState(false),[busy,setBusy]=useState(false),[rows,setRows]=useState<any[]>([]);
 const refresh=()=>access('status').then(s=>{setStatus(s);setError(false);return s}).catch(()=>{setStatus(null);setError(true);});
 useEffect(()=>{let active=true;const check=()=>access('status').then(s=>{if(active){setStatus(s);setError(false);}}).catch(()=>{if(active){setStatus(null);setError(true);}});void check();const interval=setInterval(check,15000);return()=>{active=false;clearInterval(interval);};},[]);
 const state=status?.state;const text=error?'Não foi possível confirmar o acesso.':status?.allowed?'Acesso autorizado':state==='approved'?'Acesso expirado':state==='pending'?'A aguardar aprovação':state==='suspended'?'Acesso suspenso':state==='denied'?'Acesso recusado':'Solicitar acesso';
 async function run(fn:()=>Promise<unknown>){setBusy(true);try{await fn();await refresh();}catch{setError(true);}finally{setBusy(false);}}
 return <div className="kumosi-theme" dir={locale==='ar'?'rtl':'ltr'}>
 <section className="mx-auto max-w-lg p-5 space-y-4">
 <Link to="/profile">{uiText('Voltar ao perfil')}</Link>
 <header><p>KOSOLOLA</p><KumosiSymbol/><h1 className="text-3xl font-semibold">KUMOSI</h1><p>{uiText('Ligar por perto')}</p></header>
 <p role="status" className="kumosi-status">{status?.allowed?<Check aria-hidden="true"/>:state==='pending'?<Clock aria-hidden="true"/>:<Pause aria-hidden="true"/>}{copy[text]}</p>
 {!status?.allowed&&<><p>{uiText('Sujeito à aprovação do administrador')}</p><Button disabled={busy||!status||state!=='none'} onClick={()=>void run(()=>access('request'))}><Send aria-hidden="true"/>{uiText('Solicitar acesso')}</Button><Button variant="outline" disabled={busy} onClick={()=>void refresh()}>{uiText('Tentar novamente')}</Button></>}
 {status?.admin&&<details><summary>{uiText('Administrar acessos KUMOSI')}</summary><Button disabled={busy} onClick={()=>void run(async()=>setRows(await access('list')))}>{uiText('Actualizar pedidos')}</Button>{rows.map(row=><article key={row.user_id} className="border rounded-xl p-3 my-2"><p>{row.display_name} @{row.username}</p><p>{copy[({pending:'A aguardar aprovação',approved:'Acesso autorizado',denied:'Acesso recusado',suspended:'Acesso suspenso'} as any)[row.state]]}</p>{row.expires_at&&<time>{new Date(row.expires_at).toLocaleDateString(locale)}</time>}<div className="flex flex-wrap gap-2">{[['approved','Aprovar por 30 dias'],['denied','Recusar'],['suspended','Suspender']].map(([decision,label])=><Button key={decision} disabled={busy} onClick={()=>void run(async()=>{await access('decide',row.user_id,decision);setRows(await access('list'));})}>{copy[label]}</Button>)}</div></article>)}</details>}
 </section>{status?.allowed&&children}
 </div>;
}
