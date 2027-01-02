import { useEffect,useState,useRef } from 'react';
import { ShieldCheck, RefreshCw, Search, X } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { loadAdminPages, matchesAdminUser } from '@/lib/admin-user-search';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import { studioAccess,studioPilot,type StudioEntry,type StudioAudit } from './access';
type Account = {id:string;display_name:string|null;username:string|null;email:string|null;avatar_url:string|null};
const statusLabel=(row:StudioEntry)=>row.state==='approved'&&(!row.expires_at||Date.parse(row.expires_at)<=Date.now())?'Expirado':({pending:'Pendente',approved:'Autorizado',denied:'Recusado',suspended:'Suspenso',revoked:'Revogado'} as Record<string,string>)[row.state]??row.state;
const input='mt-1 block min-h-11 w-full rounded-xl border border-border/50 bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
export default function AdminStudio(){
  const {user}=useAuth();
  return <AdminAccount key={user?.id??'none'}/>;
}
function AdminAccount(){
  const [rows,setRows]=useState<StudioEntry[]>([]),[audit,setAudit]=useState<StudioAudit[]>([]);
  const [page,setPage]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState(false);
  const [target,setTarget]=useState(''),[state,setState]=useState('approved'),[plan,setPlan]=useState('trial'),[days,setDays]=useState(30),[reason,setReason]=useState('');
  const [accounts,setAccounts]=useState<Account[]>([]),[grants,setGrants]=useState<StudioEntry[]>([]);
  const [search,setSearch]=useState(''),[directoryBusy,setDirectoryBusy]=useState(true),[directoryError,setDirectoryError]=useState(false);
  const [limit,setLimit]=useState(20);
  const request=useRef(0);
  const formRef=useRef<HTMLDivElement>(null);
  const selected=accounts.find(a=>a.id===target);
  const selectedGrant=grants.find(a=>a.user_id===target);
  const matches=accounts.filter(a=>matchesAdminUser(a,search));
  async function directory(){
    const version=++request.current;
    setDirectoryBusy(true);setDirectoryError(false);setAccounts([]);setGrants([]);
    try {
      const status=await studioAccess<{admin:boolean}>('status');
      if(status.admin!==true)throw new Error('admin_required');
      const [users,all]=await Promise.all([
        loadAdminPages<Account>((from,to)=>supabase.from('profiles').select('id,display_name,username,email,avatar_url').order('display_name').order('id').range(from,to)),
        (async()=>{const all:StudioEntry[]=[];for(let p=0;;p++){const result=await studioAccess<{rows:StudioEntry[]}>('list',{page:p});all.push(...result.rows);if(result.rows.length<50)return all;}})()
      ]);
      if(version===request.current){setAccounts(users);setGrants(all);}
    }catch{if(version===request.current)setDirectoryError(true);}
    finally{if(version===request.current)setDirectoryBusy(false);}
  }
  function choose(id:string){
    setTarget(id);setReason('');setState('approved');setPlan('trial');setDays(30);
    formRef.current?.scrollIntoView({block:'start',behavior:'smooth'});
  }
  async function refresh(p:number){
    setBusy(true);setError(false);setRows([]);setAudit([]);
    try{
      const [list,history]=await Promise.all([studioAccess<{rows:StudioEntry[]}>('list',{page:p}),studioAccess<{rows:StudioAudit[]}>('audit',{page:0})]);
      setRows(list.rows);setAudit(history.rows);setPage(p);
    }catch{setError(true);}finally{setBusy(false);}
  }
  useEffect(()=>{if(studioPilot){void refresh(0);void directory();}return()=>{request.current++;};},[]);
  async function decide(){
    if(!selected||directoryBusy||directoryError||!confirm('Confirmar '+state+' para '+(selected.display_name||selected.username||selected.id)+'?'))return;
    setBusy(true);setError(false);
    try{await studioAccess('decide',{target,state,plan,days,reason});setReason('');await Promise.all([refresh(page),directory()]);}
    catch{setError(true);setBusy(false);}
  }
  if(!studioPilot)return <p>ONJANGO Studio · piloto ainda não activo.</p>;
  return <section className="space-y-4">
    <Card><CardHeader className="flex-row items-start gap-3 space-y-0"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><ShieldCheck size={22}/></div><div className="min-w-0 flex-1 space-y-2"><CardTitle className="leading-tight">ONJANGO Studio</CardTitle><CardDescription>Autorizações Premium · Ensaios e cortesias sem cobrança.</CardDescription><Badge variant="outline">Administração YAMILOOK</Badge></div></CardHeader></Card>
    {error&&<div role="alert" className="space-y-2 rounded-xl border border-destructive/30 p-4 text-sm"><p>Operação indisponível ou não autorizada.</p><Button variant="outline" onClick={()=>void refresh(page)}><RefreshCw/>Actualizar</Button></div>}
    {busy&&<p role="status">A carregar…</p>}
    {!busy&&!error&&<>
      <Card><CardHeader><CardTitle>Gerir autorização</CardTitle><CardDescription>Pesquisa e selecciona uma conta YAMILOOK.</CardDescription></CardHeader><CardContent><div ref={formRef} className="space-y-3 scroll-mt-20">
        <label className="block text-sm font-medium">Pesquisar utilizadores<div className="relative mt-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input className="pl-9 text-base" value={search} onChange={e=>{setSearch(e.target.value);setLimit(20);}} placeholder="Nome, @utilizador ou e-mail"/></div></label>
        {directoryBusy?<p role="status">A carregar utilizadores…</p>:directoryError?<div role="alert"><p>Não foi possível carregar os utilizadores.</p><Button variant="outline" onClick={()=>void directory()}>Tentar novamente</Button></div>:<>
          <p className="text-xs text-muted-foreground">{matches.length} utilizadores encontrados</p>
          <div className="max-h-64 overflow-y-auto divide-y rounded-xl border">{matches.slice(0,limit).map(a=>{
            const grant=grants.find(g=>g.user_id===a.id);
            return <button type="button" key={a.id} aria-pressed={target===a.id} onClick={()=>choose(a.id)} className="flex w-full items-center gap-3 p-3 text-left aria-pressed:bg-primary/10">
              <Avatar><AvatarImage src={a.avatar_url??undefined}/><AvatarFallback>{(a.display_name||a.username||'?').slice(0,1).toUpperCase()}</AvatarFallback></Avatar>
              <span className="min-w-0 flex-1"><span className="block font-medium break-words">{a.display_name||a.username||'Sem nome'}</span><span className="block text-xs text-muted-foreground break-all">{a.username?'@'+a.username:''}{a.email?' · '+a.email:''}</span><span className="block text-xs">{grant?statusLabel(grant):'Sem autorização individual'}</span></span>
            </button>;
          })}</div>
          {!matches.length&&<p>Nenhum utilizador corresponde à pesquisa.</p>}
          {matches.length>limit&&<Button variant="outline" onClick={()=>setLimit(n=>n+20)}>Mostrar mais</Button>}
        </>}
        {selected&&<div className="flex items-center gap-2 rounded-xl border p-3"><div className="flex-1 min-w-0"><p className="text-xs text-muted-foreground">Conta seleccionada</p><p className="font-semibold break-words">{selected.display_name||selected.username||selected.id}</p><p className="text-xs">{selectedGrant?statusLabel(selectedGrant):'Sem autorização individual'}</p></div><Button variant="ghost" size="icon" aria-label="Limpar selecção" onClick={()=>{setTarget('');setReason('');}}><X/></Button></div>}
        </div><form className="space-y-4" onSubmit={e=>{e.preventDefault();void decide();}}>
        
        <label className="block text-sm font-medium">Decisão<select className={input} value={state} onChange={e=>setState(e.target.value)}><option value="approved">Autorizar / renovar</option><option value="denied">Recusar</option><option value="suspended">Suspender</option><option value="revoked">Revogar</option></select></label>
        {state==='approved'&&<><label className="block text-sm font-medium">Plano<select className={input} value={plan} onChange={e=>setPlan(e.target.value)}><option value="trial">Experimental</option><option value="courtesy">Cortesia</option></select></label>
          <label className="block text-sm font-medium">Validade<select className={input} value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,30,90].map(d=><option key={d} value={d}>{d} dias</option>)}</select></label></>}
        <label className="block text-sm font-medium">Motivo<textarea className={input} required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <Button type="submit" disabled={!selected||directoryBusy||directoryError||!reason.trim()}>Aplicar decisão</Button>
      </form></CardContent></Card>
      <h3 className="font-semibold">Pedidos e autorizações</h3>
      {!rows.length&&<p>Sem registos nesta página.</p>}
      {rows.map(row=><Card key={row.user_id} className="space-y-2 p-4 break-words"><p className="font-medium">{row.display_name??row.user_id} {row.username&&'@'+row.username}</p><p className="text-xs text-muted-foreground">{row.user_id}</p><div className="flex flex-wrap items-center gap-2"><Badge variant={row.state==='approved'&&!!row.expires_at&&Date.parse(row.expires_at)>Date.now()?'default':'secondary'}>{row.state==='approved'&&(!row.expires_at||Date.parse(row.expires_at)<=Date.now())?'Expirado':({pending:'Pendente',approved:'Autorizado',denied:'Recusado',suspended:'Suspenso',revoked:'Revogado'} as Record<string,string>)[row.state]??row.state}</Badge><span className="text-xs text-muted-foreground">{row.plan==='trial'?'Experimental':row.plan==='courtesy'?'Cortesia':'—'} {row.expires_at&&new Date(row.expires_at).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</span></div><Button variant="outline" onClick={()=>choose(row.user_id)}>Seleccionar conta</Button></Card>)}
      <div className="flex gap-2"><Button variant="outline" disabled={page===0} onClick={()=>void refresh(page-1)}>Anterior</Button><Button variant="outline" disabled={rows.length<50} onClick={()=>void refresh(page+1)}>Próxima</Button></div>
      <h3 className="font-semibold">Últimas 50 decisões</h3>
      {audit.map(a=><Card key={a.id} className="space-y-1 rounded-xl p-4 text-sm break-words"><p>{a.state} · {a.plan??'—'} · {a.reason}</p><p className="text-xs text-muted-foreground">{a.actor} → {a.subject}</p><time>{new Date(a.created_at).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</time></Card>)}
    </>}
  </section>;
}
