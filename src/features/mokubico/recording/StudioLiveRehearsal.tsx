import {useState,useEffect} from 'react';
import {uiText} from '@/i18n/ui-copy';
import {gates,rehearsalReady,moderate,type Gate,type Question} from './liveRehearsal';
const labels:Record<Gate,string>={consent:'Autorizações de transmissão verificadas (simulação)',audience:'Acesso da audiência revisto (simulação)',program:'Retorno de programa revisto (simulação)',audio:'Áudio revisto (simulação)',recording:'Gravação e recuperação revistas (simulação)',stop:'Procedimento de encerramento revisto (simulação)'};
export function StudioLiveRehearsal({title:initial}:{title:string}){
 const [title,setTitle]=useState(initial),[audience,setAudience]=useState('invite');
 const [checked,setChecked]=useState<Gate[]>([]),[phase,setPhase]=useState<'prepare'|'running'|'ended'>('prepare');
 const [start,setStart]=useState(0),[elapsed,setElapsed]=useState(0);
 const [questions,setQuestions]=useState<Question[]>([]),[draft,setDraft]=useState('');
 const ready=rehearsalReady(checked,title);
 useEffect(()=>{if(phase!=='running')return;const tick=()=>setElapsed(Math.max(0,Math.floor((Date.now()-start)/1000)));tick();const t=setInterval(tick,1000);return()=>clearInterval(t);},[phase,start]);
 const css='min-h-11 rounded-lg border bg-background p-2 text-foreground disabled:opacity-50';
 return <details className="w-full rounded-lg border p-3">
  <summary className="font-semibold">{uiText("ONJANGO STUDIO LIVE · ensaio")}</summary>
  <p role="status">{uiText("Simulação local. Não transmite, não cria audiência real nem concede acessos.")}</p>
  <label>{uiText("Título do programa")}<input className={css+' w-full'} value={title} maxLength={100} disabled={phase==='running'} onChange={e=>{setTitle(e.target.value);setChecked([]);}}/></label>
  <label>{uiText("Audiência pretendida")}<select className={css} value={audience} disabled={phase==='running'} onChange={e=>{setAudience(e.target.value);setChecked([]);}}>
   <option value="invite">{uiText("Por convite")}</option><option value="private">{uiText("Privada")}</option><option value="public">{uiText("Pública")}</option>
  </select></label>
  {gates.map(g=><label key={g} className="block"><input type="checkbox" checked={checked.includes(g)} disabled={phase==='running'} onChange={e=>setChecked(old=>e.target.checked?[...old,g]:old.filter(x=>x!==g))}/>{uiText(labels[g])}</label>)}
  {phase==='running'?<><p className="font-semibold">{uiText("Ensaio em curso")} · {Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,'0')}</p><button type="button" className={css} onClick={()=>setPhase('ended')}>{uiText("Terminar ensaio")}</button></>:<button type="button" className={css} disabled={!ready} onClick={()=>{setStart(Date.now());setElapsed(0);setQuestions([]);setPhase('running');}}>{uiText("Iniciar ensaio local")}</button>}
  {phase==='ended'&&<p>{uiText("Ensaio terminado. Nenhuma transmissão foi efectuada.")}</p>}
  {phase==='running'&&<section className="grid gap-2">
   <h3 className="font-semibold">{uiText("Moderação de perguntas fictícias")}</h3>
   <input className={css} maxLength={300} value={draft} onChange={e=>setDraft(e.target.value)} aria-label={uiText("Pergunta de teste")}/>
   <button type="button" className={css} disabled={!draft.trim()||questions.length>=50} onClick={()=>{setQuestions(old=>[...old,{id:crypto.randomUUID(),text:draft.trim(),state:'pending'}]);setDraft('');}}>{uiText("Adicionar pergunta de teste")}</button>
   {questions.map(q=><div key={q.id} className="rounded border p-2 break-words"><p>{q.text}</p><p>{uiText(q.state==='pending'?'Por moderar':q.state==='approved'?'Aprovada':'Recusada')}</p>{q.state==='pending'&&<div className="flex gap-2"><button type="button" className={css} onClick={()=>setQuestions(old=>moderate(old,q.id,'approved'))}>{uiText("Aprovar")}</button><button type="button" className={css} onClick={()=>setQuestions(old=>moderate(old,q.id,'rejected'))}>{uiText("Recusar")}</button></div>}</div>)}
  </section>}
 </details>;
}
