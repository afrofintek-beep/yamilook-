import { useEffect,useState } from 'react';
import { ShieldCheck, RefreshCw } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { studioAccess,studioPilot,type StudioEntry,type StudioAudit } from './access';
const input='mt-1 block min-h-11 w-full rounded-xl border border-border/50 bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
export default function AdminStudio(){
  const {user}=useAuth();
  return <AdminAccount key={user?.id??'none'}/>;
}
function AdminAccount(){
  const [rows,setRows]=useState<StudioEntry[]>([]),[audit,setAudit]=useState<StudioAudit[]>([]);
  const [page,setPage]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState(false);
  const [target,setTarget]=useState(''),[state,setState]=useState('approved'),[plan,setPlan]=useState('trial'),[days,setDays]=useState(30),[reason,setReason]=useState('');
  async function refresh(p:number){
    setBusy(true);setError(false);setRows([]);setAudit([]);
    try{
      const [list,history]=await Promise.all([studioAccess<{rows:StudioEntry[]}>('list',{page:p}),studioAccess<{rows:StudioAudit[]}>('audit',{page:0})]);
      setRows(list.rows);setAudit(history.rows);setPage(p);
    }catch{setError(true);}finally{setBusy(false);}
  }
  useEffect(()=>{if(studioPilot)void refresh(0);},[]);
  async function decide(){
    if(!confirm('Confirmar esta decisão para '+target+'?'))return;
    setBusy(true);setError(false);
    try{await studioAccess('decide',{target,state,plan,days,reason});setReason('');await refresh(page);}
    catch{setError(true);setBusy(false);}
  }
  if(!studioPilot)return <p>ONJANGO Studio · piloto ainda não activo.</p>;
  return <section className="space-y-4">
    <Card><CardHeader className="flex-row items-start gap-3 space-y-0"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><ShieldCheck size={22}/></div><div className="min-w-0 flex-1 space-y-2"><CardTitle className="leading-tight">ONJANGO Studio</CardTitle><CardDescription>Autorizações Premium · Ensaios e cortesias sem cobrança.</CardDescription><Badge variant="outline">Administração YAMILOOK</Badge></div></CardHeader></Card>
    {error&&<div role="alert" className="space-y-2 rounded-xl border border-destructive/30 p-4 text-sm"><p>Operação indisponível ou não autorizada.</p><Button variant="outline" onClick={()=>void refresh(page)}><RefreshCw/>Actualizar</Button></div>}
    {busy&&<p role="status">A carregar…</p>}
    {!busy&&!error&&<>
      <Card><CardHeader><CardTitle>Gerir autorização</CardTitle><CardDescription>Selecciona uma conta ou introduz o seu ID.</CardDescription></CardHeader><CardContent><form className="space-y-4" onSubmit={e=>{e.preventDefault();void decide();}}>
        <label className="block text-sm font-medium">ID da conta YAMILOOK<Input className="mt-1" required value={target} onChange={e=>setTarget(e.target.value)} placeholder="UUID da conta"/></label>
        <label className="block text-sm font-medium">Decisão<select className={input} value={state} onChange={e=>setState(e.target.value)}><option value="approved">Autorizar / renovar</option><option value="denied">Recusar</option><option value="suspended">Suspender</option><option value="revoked">Revogar</option></select></label>
        {state==='approved'&&<><label className="block text-sm font-medium">Plano<select className={input} value={plan} onChange={e=>setPlan(e.target.value)}><option value="trial">Experimental</option><option value="courtesy">Cortesia</option></select></label>
          <label className="block text-sm font-medium">Validade<select className={input} value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,30,90].map(d=><option key={d} value={d}>{d} dias</option>)}</select></label></>}
        <label className="block text-sm font-medium">Motivo<textarea className={input} required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <Button type="submit" disabled={!target.trim()||!reason.trim()}>Aplicar decisão</Button>
      </form></CardContent></Card>
      <h3 className="font-semibold">Pedidos e autorizações</h3>
      {!rows.length&&<p>Sem registos nesta página.</p>}
      {rows.map(row=><Card key={row.user_id} className="space-y-2 p-4 break-words"><p className="font-medium">{row.display_name??row.user_id} {row.username&&'@'+row.username}</p><p className="text-xs text-muted-foreground">{row.user_id}</p><div className="flex flex-wrap items-center gap-2"><Badge variant={row.state==='approved'&&!!row.expires_at&&Date.parse(row.expires_at)>Date.now()?'default':'secondary'}>{row.state==='approved'&&(!row.expires_at||Date.parse(row.expires_at)<=Date.now())?'Expirado':({pending:'Pendente',approved:'Autorizado',denied:'Recusado',suspended:'Suspenso',revoked:'Revogado'} as Record<string,string>)[row.state]??row.state}</Badge><span className="text-xs text-muted-foreground">{row.plan==='trial'?'Experimental':row.plan==='courtesy'?'Cortesia':'—'} {row.expires_at&&new Date(row.expires_at).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</span></div><Button variant="outline" onClick={()=>setTarget(row.user_id)}>Seleccionar conta</Button></Card>)}
      <div className="flex gap-2"><Button variant="outline" disabled={page===0} onClick={()=>void refresh(page-1)}>Anterior</Button><Button variant="outline" disabled={rows.length<50} onClick={()=>void refresh(page+1)}>Próxima</Button></div>
      <h3 className="font-semibold">Últimas 50 decisões</h3>
      {audit.map(a=><Card key={a.id} className="space-y-1 rounded-xl p-4 text-sm break-words"><p>{a.state} · {a.plan??'—'} · {a.reason}</p><p className="text-xs text-muted-foreground">{a.actor} → {a.subject}</p><time>{new Date(a.created_at).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</time></Card>)}
    </>}
  </section>;
}
