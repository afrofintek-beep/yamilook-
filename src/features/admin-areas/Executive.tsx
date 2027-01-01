import { studioPilot } from '@/features/studio-premium/access';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { accountRpc } from '@/lib/account-sessions';
import { useAdminAreas } from './useAdminAreas';

type Metrics = Record<'accounts'|'newUsers'|'users'|'ios'|'android'|'posts'|'likes'|'messages'|'calls'|'failed'|'reports'|'rooms'|'live'|'companies',number> & {
  returning:number; cohort:number; processed:number|null; finance:number|null; news:number|null;
  series:{day:string;registrations:number;posts:number}[];
  audit:{at_time:string;actor:string;event:string;subject:string}[];
};
const tile='rounded-xl border bg-card p-3 min-w-0';
const action='flex min-h-12 items-center justify-between gap-2 rounded-xl border p-3 text-sm font-medium hover:bg-muted';
export function Executive({audit=false}:{audit?:boolean}){
 const {user}=useAuth();
 const access=useAdminAreas();
 const [days,period]=useState(7);
 const [metric,choose]=useState<'registrations'|'posts'>('registrations');
 const q=useQuery({queryKey:['executive',user?.id,days],queryFn:()=>accountRpc<Metrics>('yl_summary',{days}),gcTime:0,retry:false,refetchInterval:120000});
 const m=q.data;
 if(q.isError)return <button className={action} onClick={()=>q.refetch()}>Indicadores indisponíveis · Tentar novamente</button>;
 if(!m)return <p role="status">A carregar indicadores…</p>;
 const max=Math.max(1,...m.series.map(x=>x[metric]));
 const counters=[
 ['Perfis activos',m.accounts],['Novos perfis',m.newUsers],['Contas com sessão recente',m.users],['Publicações',m.posts],
 ['Reacções',m.likes],['Denúncias por resolver',m.reports],['Contas iOS',m.ios],['Contas Android',m.android],
 ['Mensagens',m.messages],['Chamadas',m.calls],['Chamadas falhadas',m.failed],['Conversas MOKUBICO',m.rooms],
 ['Participantes em directos',m.live],['Empresas activas',m.companies],['Novos perfis do período anterior',m.cohort],['Destes, com sessão neste período',m.returning],['KUMBU de pedidos já processados',access.allowed.admin_payouts?m.processed:null],['Pedidos de pagamento',access.allowed.admin_payouts?m.finance:null],['Avisos activos',access.allowed.admin_campaigns?m.news:null]
 ] as const;
 function exportReport(){
 const csv=['Indicador;Total',...counters.filter(([,v])=>v!==null).map(([label,v])=>label+';'+v),'Dia;Novos perfis;Publicações',...m.series.map(x=>[x.day,x.registrations,x.posts].join(';'))];
 const url=URL.createObjectURL(new Blob(['\ufeff'+csv.join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='YAMILOOK-'+m.series[0].day+'-'+days+'d.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <h2 className="text-lg font-semibold">{audit?'Histórico de operações':'Visão executiva'}</h2>
 <button aria-label="Actualizar indicadores" className="p-3" onClick={()=>q.refetch()}><RefreshCw size={17} className={q.isFetching?'animate-spin':''}/></button></div>
 <div className="grid grid-cols-3 rounded-xl bg-muted p-1">{[1,7,30].map(n=><button key={n} aria-pressed={days===n} className="min-h-10 rounded-lg text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={()=>period(n)}>{n===1?'Hoje':n+' dias'}</button>)}</div>
 {audit?<><p className="text-sm">Últimas 30 alterações de funções e avisos desde a activação do registo. Hora de Luanda.</p>
 {m.audit.length===0&&<p>Sem operações no período.</p>}
 {m.audit.map((a,i)=><div className={tile} key={i}><b>{a.actor}</b> · {a.event} · {a.subject}<p className="text-sm">{new Date(a.at_time).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'})}</p></div>)}</>:<>
 {m.reports>0&&<Link className={action} to="/moderation">Ver denúncias por resolver ({m.reports}) <ArrowUpRight/></Link>}
 {m.failed>0&&<p className="text-sm rounded-xl border border-amber-500/50 p-3">{m.failed} de {m.calls} chamadas falharam no período.</p>}
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{counters.slice(0,4).map(([k,v])=><div key={k} className={tile}><strong className="block text-2xl tabular-nums">{v}</strong><span className="text-xs text-muted-foreground">{k}</span></div>)}</div>
 <div className={tile}>
 <select className="bg-background p-2 text-sm font-medium" aria-label="Indicador do gráfico" value={metric} onChange={e=>choose(e.target.value as typeof metric)}><option value="registrations">Novos perfis</option><option value="posts">Publicações</option></select>
 <div className="flex h-24 items-end gap-1 border-b">{m.series.map(x=><div key={x.day} title={x.day+' · '+x[metric]} className="flex-1 rounded-t bg-primary max-w-12" style={{height:(100*x[metric]/max)+'%'}}/>)}</div>
 <div className="flex justify-between text-xs text-muted-foreground"><span>{m.series[0].day}</span><span>{m.series.at(-1)?.day}</span></div>
 <details><summary className="cursor-pointer py-2 text-sm">Consultar por dia</summary>{m.series.map(x=><p key={x.day} className="flex justify-between text-sm">{x.day}<b>{x[metric]}</b></p>)}</details></div>
 {m.cohort>0&&<p className={tile}>Regresso dos novos utilizadores · <b>{Math.round(m.returning/m.cohort*100)}%</b><span className="block text-xs">Perfis criados no período anterior com sessão registada neste período.</span></p>}
 <div className="grid gap-x-6 sm:grid-cols-2">{counters.slice(4).map(([k,v])=>v===null?null:<div key={k} className="flex justify-between border-b py-2 text-sm"><span>{k}</span><b>{v}</b></div>)}</div>
 <p className="text-xs text-muted-foreground">Hora de Luanda. Perfis activos, empresas, denúncias pendentes e avisos activos reflectem o estado actual. As sessões incluem o navegador e a mesma conta pode usar vários dispositivos. Mensagens e chamadas incluem os serviços partilhados.</p>
 <button onClick={exportReport} className={action}>Exportar relatório CSV</button>
 </>}
 </section>;
}
export function OperationsMenu(){
 useUiLocale();
 const {allowed}=useAdminAreas();
 const groups:[string,string[][]][]=[
 ['Comunidade',[['Utilizadores e funções','#users'],['Moderação','/moderation'],['Candidaturas','#candidates'],['Conteúdos e iniciativas','#content']]],
 ['Comunicação',[
 ...(allowed.admin_campaigns?[['Actualizações e testes','/admin/actualizacoes'],['Campanhas','/admin/campanhas'],['Convites','/admin/convites']]:[]),
 ...(allowed.admin_trusted_invites?[['Convites de confiança','/admin/convites-confianca']]:[])]],
 ['Serviços e negócios',[['Sessões em directo','#live'],['Academia · Mentores','/admin/mentors'],['Planos e facturação','/admin/billing'],...(studioPilot?[['ONJANGO Studio · Premium','#studio']]:[]),['Áreas de gestão','/admin/areas']]],
 ['Segurança e sistema',[['Acessos e grupos','/admin/acessos'],['Gestão KUMOSI','#kumosi'],['Histórico de operações','#audit'],['Actividade','#activity'],...(allowed.admin_test_data?[['Ferramentas técnicas','/admin/ferramentas']]:[])]]
 ];
 return <>{groups.map(([heading,items])=>items.length>0&&<section key={heading} className="space-y-2"><h2 className="font-semibold">{heading==='Segurança e sistema'?uiText('Segurança e sistema'):heading}</h2><div className="grid gap-2 sm:grid-cols-2">{items.map(([label,to])=><Link className={action} key={to} to={to}>{to==='#kumosi'?uiText('Gestão KUMOSI'):label}<ArrowUpRight size={16} className="shrink-0 text-primary"/></Link>)}</div></section>)}</>;
}