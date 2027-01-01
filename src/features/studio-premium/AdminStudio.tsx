import { useEffect,useState } from 'react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { studioAccess,studioPilot,type StudioEntry,type StudioAudit } from './access';
const input='w-full rounded-lg border bg-background p-2';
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
    <h2 className="text-xl font-semibold">ONJANGO Studio · Autorizações Premium</h2>
    <p className="text-sm">Aprovação administrativa de ensaios e cortesias. Não cria cobranças nem altera o plano MOKUBICO Pro.</p>
    {error&&<p role="alert">Operação indisponível ou não autorizada. <Button onClick={()=>void refresh(page)}>Actualizar</Button></p>}
    {busy&&<p role="status">A carregar…</p>}
    {!busy&&!error&&<>
      <form className="rounded-xl border p-4 space-y-3" onSubmit={e=>{e.preventDefault();void decide();}}>
        <label className="block">ID da conta YAMILOOK<input className={input} required value={target} onChange={e=>setTarget(e.target.value)} placeholder="UUID da conta"/></label>
        <label className="block">Decisão<select className={input} value={state} onChange={e=>setState(e.target.value)}><option value="approved">Autorizar / renovar</option><option value="denied">Recusar</option><option value="suspended">Suspender</option><option value="revoked">Revogar</option></select></label>
        {state==='approved'&&<><label className="block">Plano<select className={input} value={plan} onChange={e=>setPlan(e.target.value)}><option value="trial">Experimental</option><option value="courtesy">Cortesia</option></select></label>
          <label className="block">Validade<select className={input} value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,30,90].map(d=><option key={d} value={d}>{d} dias</option>)}</select></label></>}
        <label className="block">Motivo<textarea className={input} required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <Button type="submit" disabled={!target.trim()||!reason.trim()}>Aplicar decisão</Button>
      </form>
      <h3 className="font-semibold">Pedidos e autorizações</h3>
      {!rows.length&&<p>Sem registos nesta página.</p>}
      {rows.map(row=><article key={row.user_id} className="rounded-lg border p-3 break-words"><p className="font-medium">{row.display_name??row.user_id} {row.username&&'@'+row.username}</p><p className="text-xs text-muted-foreground">{row.user_id}</p><p>{row.state} · {row.plan??'—'} {row.expires_at&&new Date(row.expires_at).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</p><Button variant="outline" onClick={()=>setTarget(row.user_id)}>Seleccionar conta</Button></article>)}
      <div className="flex gap-2"><Button variant="outline" disabled={page===0} onClick={()=>void refresh(page-1)}>Anterior</Button><Button variant="outline" disabled={rows.length<50} onClick={()=>void refresh(page+1)}>Próxima</Button></div>
      <h3 className="font-semibold">Últimas 50 decisões</h3>
      {audit.map(a=><article key={a.id} className="rounded-lg border p-3 text-sm break-words"><p>{a.state} · {a.plan??'—'} · {a.reason}</p><p>{a.actor} → {a.subject}</p><time>{new Date(a.created_at).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</time></article>)}
    </>}
  </section>;
}
