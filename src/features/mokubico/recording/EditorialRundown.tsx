import {useEffect,useState} from 'react';
import {uiText} from '@/i18n/ui-copy';
import {cleanBackstage} from './backstageProtocol';

type Segment={id:string;title:string;minutes:number;cue:string;guest:string;media:string};
const initial:Segment[]=[
  {id:'opening',title:'Abertura',minutes:5,cue:'Bem-vindos a Conversas de Liderança.',guest:'',media:''},
  {id:'interview',title:'Entrevista',minutes:7,cue:'Que mudança de mentalidade considera essencial?',guest:'',media:''},
  {id:'debate',title:'Debate',minutes:10,cue:'Como alinhar liderança e liderados?',guest:'',media:''},
  {id:'reflections',title:'Reflexões',minutes:5,cue:'Qual é a sua principal recomendação?',guest:'',media:''},
  {id:'closing',title:'Encerramento',minutes:3,cue:'Obrigado pela participação. Até ao próximo programa.',guest:'',media:''}
];
export function EditorialRundown({send}:{send:(text:string)=>Promise<boolean>}){
  const [segments,setSegments]=useState<Segment[]>(()=>initial.map(s=>({...s})));
  const [active,setActive]=useState('opening');
  const [start,setStart]=useState<number|null>(null);
  const [elapsed,setElapsed]=useState(0);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const current=segments.find(s=>s.id===active);
  useEffect(()=>{
    if(start===null)return;
    const tick=()=>setElapsed(Math.max(0,Math.floor((Date.now()-start)/1000)));
    tick();const timer=setInterval(tick,250);return()=>clearInterval(timer);
  },[start]);
  function edit(id:string,patch:Partial<Segment>){setSegments(old=>old.map(s=>s.id===id?{...s,...patch}:s));}
  function select(id:string){setActive(id);setStart(null);setElapsed(0);setStatus('');}
  function move(id:string,delta:number){setSegments(old=>{const i=old.findIndex(s=>s.id===id),j=i+delta;if(i<0||j<0||j>=old.length)return old;const next=[...old];[next[i],next[j]]=[next[j],next[i]];return next;});}
  async function cue(text:string){setBusy(true);try{setStatus(await send(cleanBackstage(text))?uiText("Indicação enviada; leitura não confirmada"):uiText("Não foi possível enviar"));}finally{setBusy(false);}}
  const css='min-h-11 rounded-lg border bg-background p-2 text-foreground';
  const time=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  return <details className="mt-3 w-full rounded-lg border p-2">
    <summary className="cursor-pointer font-semibold">{uiText("Régie editorial · alinhamento")}</summary>
    <p>{uiText("Plano local do realizador, não gravado. Preparar indicações, não activar conteúdos automaticamente.")}</p>
    <p>{uiText("Duração prevista")}: {segments.reduce((n,s)=>n+s.minutes,0)} min</p>
    <div className="flex flex-wrap gap-2">{segments.map(s=><button type="button" key={s.id} className={css+(active===s.id?' border-amber-500':'')} aria-pressed={active===s.id} onClick={()=>select(s.id)}>{s.title||uiText("Segmento")} · {s.minutes} min</button>)}</div>
    {current&&<div className="mt-2 grid gap-2">
      <label>{uiText("Título do segmento")}<input className={css+' w-full'} maxLength={80} value={current.title} onChange={e=>edit(active,{title:e.target.value})}/></label>
      <label>{uiText("Duração (minutos)")}<input className={css+' w-full'} type="number" min={1} max={120} value={current.minutes} onChange={e=>edit(active,{minutes:Math.max(1,Math.min(120,Math.floor(Number(e.target.value)||1)))})}/></label>
      <label>{uiText("Convidado e cargo (confirmar antes de publicar)")}<input className={css+' w-full'} maxLength={120} value={current.guest} onChange={e=>edit(active,{guest:e.target.value})}/></label>
      <label>{uiText("Pergunta ou texto preparado")}<textarea className={css+' w-full'} maxLength={500} rows={3} value={current.cue} onChange={e=>edit(active,{cue:e.target.value})}/></label>
      <label>{uiText("Nota de produção: genérico, imagem ou vídeo a preparar")}<input className={css+' w-full'} maxLength={200} value={current.media} onChange={e=>edit(active,{media:e.target.value})}/></label>
      <p>{uiText("Cronómetro do segmento")}: <strong className="tabular-nums">{time(elapsed)}</strong> / {time(current.minutes*60)} {elapsed>=current.minutes*60&&uiText("Tempo excedido")}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={css} onClick={()=>setStart(Date.now()-elapsed*1000)} disabled={start!==null}>{uiText("Iniciar cronómetro")}</button>
        <button type="button" className={css} onClick={()=>setStart(null)} disabled={start===null}>{uiText("Pausar cronómetro")}</button>
        <button type="button" className={css} onClick={()=>{setStart(null);setElapsed(0);}}>{uiText("Repor")}</button>
        <button type="button" className={css} disabled={busy||!cleanBackstage(current.cue)} onClick={()=>void cue(current.cue)}>{uiText("Enviar ao teleponto")}</button>
        <button type="button" className={css} onClick={()=>move(active,-1)}>{uiText("Subir segmento")}</button>
        <button type="button" className={css} onClick={()=>move(active,1)}>{uiText("Descer segmento")}</button>
        <button type="button" className={css} disabled={segments.length<=1} onClick={()=>{const next=segments.filter(s=>s.id!==active);setSegments(next);select(next[0].id);}}>{uiText("Remover segmento")}</button>
        <button type="button" className={css} disabled={segments.length>=30} onClick={()=>{const id=crypto.randomUUID();setSegments(old=>[...old,{id,title:'',minutes:5,cue:'',guest:'',media:''}]);select(id);}}>{uiText("Adicionar segmento")}</button>
      </div>
      <p role="status">{status}</p>
    </div>}
  </details>;
}
