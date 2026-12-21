import {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Capacitor} from '@capacitor/core';
import {useAuth} from '@/hooks/useAuth';
import {accountRpc,deviceDescriptor} from '@/lib/account-sessions';
import {Button} from '@/components/ui/button';
import {supabase} from '@/integrations/supabase/client';

const build=import.meta.env.APP_BUILD_ID;
const audience={pilot:'Grupo piloto · até 25 contas',all:'Todas as contas activas',iOS:'iOS (últimos 90 dias)',Android:'Android (últimos 90 dias)',unconfirmed:'Sem utilização da app confirmada'};
const field='w-full rounded-lg border bg-background p-3';
const panel='rounded-xl border bg-card p-4 space-y-3 break-words';
type Preferences={mail:boolean;push:boolean};
type Item={id:string;title:string;body:string;later:string|null};
type Report={id:string;title:string;audience:keyof typeof audience;created:string;active:boolean;build:string;total:number;seen:number;opened:number;clicked:number;adopted:number;pending:number;emails:number;pushes:number;failed:number;sending:number};
const news=<T,>(op:string,payload:object)=>accountRpc<T>('yl_news',{op,payload});
const admin=<T,>(op:string,payload:object={})=>accountRpc<T>('yl_admin',{op,payload});
export function ReleaseInbox({home=false}:{home?:boolean}){
 const {user}=useAuth();
 if(!user||!['www.yamilook.com','yamilook.com','localhost'].includes(location.hostname))return null;
 return <Inbox key={user.id} uid={user.id} home={home}/>;
}
function Inbox({uid,home}:{uid:string;home:boolean}){
 const [error,setError]=useState(false);
 const [busy,setBusy]=useState(false);
 const [expanded,setExpanded]=useState('');
 const native=Capacitor.isNativePlatform();
 const ios=deviceDescriptor(navigator.userAgent,'/').p_platform==='iOS';
 const query=useQuery({queryKey:['yl-news',uid],queryFn:()=>news<{prefs:Preferences|null;items:Item[]}>('check',{native,build}),refetchInterval:120000,staleTime:30000,retry:false,gcTime:0});
 const items=query.data?.items||[];
 const top=items.find(i=>!i.later);
 const prefs=query.data?.prefs||{mail:false,push:false};
 useEffect(()=>{
 if(!home||!top)return;
 const seen=()=>{if(!document.hidden)void news('seen',{id:top.id}).catch(()=>{});};
 seen();document.addEventListener('visibilitychange',seen);
 return ()=>document.removeEventListener('visibilitychange',seen);
 },[home,top?.id]);
 if(home&&!top)return null;
 if(!query.data)return query.isError?<Button onClick={()=>query.refetch()}>Tentar carregar novidades</Button>:null;
 async function act(op:string,payload:object){
 setBusy(true);setError(false);
 try{await news(op,payload);if(op!=='open')await query.refetch();return true;}
 catch{setError(true);return false;}finally{setBusy(false);}
 }
 return <section aria-label="Novidades da YAMILOOK" className={home?'fixed z-40 inset-x-3 bottom-24 mx-auto max-w-md max-h-[55dvh] overflow-auto shadow-xl '+panel:'m-3 '+panel}>
 <strong className="text-sm">Novidades da YAMILOOK</strong>
 {(home&&top?[top]:items).map(i=><article key={i.id} className="space-y-2 border-t pt-2">
 <button className="text-left font-semibold break-all" aria-expanded={expanded===i.id} onClick={()=>{setExpanded(expanded===i.id?'':i.id);if(expanded!==i.id)void act('open',{id:i.id});}}>{i.title} · {expanded===i.id?'Fechar':'Ver novidades'}</button>
 {expanded===i.id&&<><p className="whitespace-pre-wrap break-words">{i.body}</p>
 <p className="text-sm text-muted-foreground">Usa a tua conta habitual. {ios?'No TestFlight, toca em Instalar ou Actualizar, se disponível.':'Abre a versão web actualizada da YAMILOOK.'}</p>
 <a className="inline-block rounded-lg bg-primary px-4 py-2 text-primary-foreground" href={ios?'https://testflight.apple.com/join/UjSsJHvs':'https://www.yamilook.com/'} onClick={async e=>{e.preventDefault();const url=e.currentTarget.href;await act('click',{id:i.id});location.assign(url);}}>{ios?'Abrir TestFlight':'Experimentar agora'}</a></>}
 {home&&<Button disabled={busy} variant="ghost" onClick={()=>act('later',{id:i.id})}>Mais tarde</Button>}
 </article>)}
 {!home&&<details><summary className="cursor-pointer">Gerir avisos de actualizações</summary>
 <p className="text-sm my-2">Recebe também avisos pelos canais que autorizares. Podes desligá-los aqui.</p>
 {(['mail','push'] as const).map(k=><label key={k} className="flex gap-2 py-2"><input type="checkbox" disabled={busy} checked={prefs[k]} onChange={e=>act('prefs',{...prefs,[k]:e.target.checked})}/>{k==='mail'?'E-mail confirmado':'Push no iPhone com notificações autorizadas'}</label>)}</details>}
 {error&&<p role="alert">Não foi possível guardar. Tenta novamente.</p>}
 </section>;
}
export function ReleaseAdmin(){
 const {user}=useAuth();
 type Person={id:string;username:string;display_name:string};
 const [people,pick]=useState<Person[]>([]);
 const [term,search]=useState('');
 const [draft,set]=useState({title:'',body:'',audience:'all',mail:false,push:false});
 const name=term.trim().replace(/^@/,'');
 const found=useQuery({queryKey:['yl-find',user?.id,name],queryFn:()=>admin<Person[]>('lookup',{name}),enabled:draft.audience==='pilot'&&name.length>=2,gcTime:0,retry:false});
 const ids=draft.audience==='pilot'?people.map(p=>p.id):[];
 const [preview,show]=useState<{id:string;total:number;mail:number;push:number}|null>(null);
 const [busy,lock]=useState(false);
 const [message,tell]=useState('');
 const reports=useQuery({queryKey:['yl-admin',user?.id],queryFn:()=>admin<Report[]>('list'),retry:false,gcTime:0});
 if(!reports.data)return reports.isError?<button className="p-3" onClick={()=>reports.refetch()}>Central indisponível. Verifica o acesso e tenta novamente.</button>:<p role="status">A carregar a central…</p>;
 async function run(fn:()=>Promise<void>){
 lock(true);tell('');
 try{await fn();}catch{tell('Não foi possível concluir. Actualiza os indicadores e verifica o histórico antes de repetir.');}
 finally{lock(false);void reports.refetch();}
 }
 async function dispatch(id:string){
 for(;;){
 const {data,error}=await supabase.functions.invoke('yl-dispatch',{body:{campaign:id}});
 if(error)throw error;
 if(!data.more)break;
 }
 }
 return <section className={panel}>
 <h2 className="text-xl font-bold">Central de Actualizações e Novidades</h2>
 <p className="text-sm">O aviso fica disponível durante 14 dias. A utilização da app é registada desde a activação da central. O sistema identifica iOS e Android também no navegador.</p>
 <fieldset disabled={busy||!!preview} className="space-y-2">
 <label>Público<select className={field} value={draft.audience} onChange={e=>set({...draft,audience:e.target.value})}>{Object.entries(audience).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 {draft.audience==='pilot'&&<div className="space-y-2">
 <input aria-label="Procurar utilizador" placeholder="Início do nome de utilizador" maxLength={60} className={field} value={term} onChange={e=>search(e.target.value)}/>
 {found.isError&&<p role="alert">Pesquisa indisponível.</p>}
 {found.data?.length===0&&<p>Sem resultados.</p>}
 {found.data?.filter(p=>!ids.includes(p.id)).map(p=><button type="button" key={p.id} className="block w-full text-left min-h-11 border-b" disabled={ids.length>=25} onClick={()=>{pick([...people,p]);search('')}}>Adicionar @{p.username} · {p.display_name}</button>)}
 <strong>Seleccionados ({people.length}/25)</strong>
 {people.map(p=><button type="button" className="block min-h-11 text-left" key={p.id} onClick={()=>pick(people.filter(x=>x.id!==p.id))}>@{p.username} · Remover</button>)}
 </div>}
 <input aria-label="Título" className={field} maxLength={80} placeholder="Título da novidade" value={draft.title} onChange={e=>set({...draft,title:e.target.value})}/>
 <textarea aria-label="Mensagem" className={field} rows={4} maxLength={500} placeholder="O que mudou e como experimentar" value={draft.body} onChange={e=>set({...draft,body:e.target.value})}/>
 {(['mail','push'] as const).map(k=><label className="block" key={k}><input type="checkbox" checked={draft[k]} onChange={e=>set({...draft,[k]:e.target.checked})}/> Avisar também por {k==='mail'?'e-mail':'push no iPhone'} com autorização</label>)}
 </fieldset>
 {!preview?<Button disabled={busy||(draft.audience==='pilot'&&!ids.length)||!draft.title.trim()||!draft.body.trim()} onClick={()=>run(async()=>show({...await admin<{total:number;mail:number;push:number}>('preview',{...draft,ids}),id:crypto.randomUUID()}))}>Pré-visualizar</Button>:
 <div className={panel}><strong>{draft.title}</strong><p className="whitespace-pre-wrap">{draft.body}</p>
 <p>iOS abre o TestFlight. Android e computador abrem a versão web.</p>
 <p>{draft.audience==='pilot'?people.map(p=>'@'+p.username).join(', '):audience[draft.audience as keyof typeof audience]}</p><p>{preview.total} {preview.total===1?'conta':'contas'} · {draft.mail?preview.mail:0} e-mails · {draft.push?preview.push:0} avisos push</p>
 <p>Os avisos externos remetem para as Notificações da YAMILOOK.</p>
 <Button disabled={busy} variant="outline" onClick={()=>show(null)}>Editar</Button>
 <Button disabled={busy||!preview.total} onClick={()=>run(async()=>{
 await admin('publish',{...draft,ids,id:preview.id,total:preview.total,build});
 show(null);pick([]);search('');set({...draft,title:'',body:''});tell('Aviso publicado na YAMILOOK.');
 if(draft.mail||draft.push)await dispatch(preview.id);
 })}>Publicar para {preview.total} {preview.total===1?'conta':'contas'}</Button></div>}
 <p role="status">{busy?'A processar…':message}</p>
 <Button variant="outline" onClick={()=>reports.refetch()}>Actualizar indicadores</Button>
 <p className="text-xs">Utilização mede o acesso à versão web indicada, incluindo dentro da app. Aceitação pelo fornecedor não confirma leitura.</p>
 {reports.data.map(r=><article key={r.id} className={panel}><strong>{r.title}</strong>
 <p>{audience[r.audience]} · {new Date(r.created).toLocaleDateString('pt-PT')} · {r.active?'Activo':'Encerrado'}</p>
 <p>Destinatários {r.total} · Exibidos {r.seen} · Abertos {r.opened} · Cliques {r.clicked} · Utilizaram a versão {r.build} — {r.adopted}</p>
 <p>Aceites por e-mail {r.emails} · Push aceites {r.pushes} · Pendentes {r.pending} · Em envio {r.sending} · Falhas {r.failed}</p>
 {r.active&&r.pending>0&&<Button disabled={busy} onClick={()=>run(()=>dispatch(r.id))}>Continuar envios</Button>}
 {r.active&&<Button disabled={busy} variant="outline" onClick={()=>{if(confirm('Encerrar este aviso e cancelar envios pendentes?'))void run(async()=>{await admin('stop',{id:r.id});});}}>Encerrar aviso</Button>}</article>)}
 </section>;
}