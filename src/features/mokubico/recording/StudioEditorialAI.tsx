import {useEffect,useState,useRef} from 'react';
import {uiText} from '@/i18n/ui-copy';
import {editorialBlocks,editorialDescription,reviewWindow} from './editorialSuggestions';
import type {Clip} from './archive';
export function StudioEditorialAI({clip,transcript,minutes}:{clip:Clip;transcript:string;minutes:string}){
 const [url,setUrl]=useState('');
 const [duration,setDuration]=useState(0);
 const [selected,setSelected]=useState(0);
 const [length,setLength]=useState(60);
 const [title,setTitle]=useState(clip.title);
 const [description,setDescription]=useState('');
 const [confirmed,setConfirmed]=useState(false);
 const [status,setStatus]=useState('');
 const player=useRef<HTMLVideoElement>(null);
 const blocks=editorialBlocks(transcript);
 const block=blocks[selected];
 const range=block?reviewWindow(block.start,length,duration):null;
 useEffect(()=>{const u=URL.createObjectURL(clip.blob);setUrl(u);return()=>URL.revokeObjectURL(u);},[clip.blob]);
 useEffect(()=>{setSelected(0);setDescription('');setConfirmed(false);setStatus('');},[transcript]);
 const css='min-h-11 rounded-lg border p-2 disabled:opacity-50';
 function prepare(i:number){setSelected(i);setDescription(editorialDescription(clip.title,blocks[i]));setConfirmed(false);setStatus('');}
 function preview(){const v=player.current;if(!v||!range)return;v.currentTime=range.start;void v.play().catch(()=>setStatus(uiText("Não foi possível reproduzir")));}
 function exportBrief(){
  if(!confirmed||!range)return;
  const data=[title,description,'Intervalo revisto: '+range.start+'–'+range.end+' s','Referência: '+clip.id].join('\n\n');
  const u=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='ONJANGO-editorial.txt';a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);
 }
 return <details className="rounded-lg border p-3">
  <summary className="font-semibold">{uiText("ONJANGO STUDIO AI · revisão editorial")}</summary>
  <p>{uiText("Assistência local baseada na transcrição por IA. Os blocos têm cerca de cinco minutos; não são marcas exactas de frases nem uma selecção automática dos melhores momentos.")}</p>
  {!blocks.length?<p>{uiText("Não existem blocos com referências temporais para rever.")}</p>:<>
   <video ref={player} src={url} controls playsInline preload="metadata" className="w-full max-h-60" onLoadedMetadata={e=>setDuration(e.currentTarget.duration)} onDurationChange={e=>setDuration(e.currentTarget.duration)} onTimeUpdate={e=>{if(range&&e.currentTarget.currentTime>=range.end)e.currentTarget.pause();}}/>
   <label>{uiText("Bloco da transcrição")}<select className="w-full rounded border bg-background p-2" value={selected} onChange={e=>prepare(Number(e.target.value))}>{blocks.map((b,i)=><option key={b.start} value={i}>{Math.floor(b.start/60)}:{String(b.start%60).padStart(2,'0')} · {b.heading}</option>)}</select></label>
   <div className="flex gap-2">{[30,60,90].map(n=><button key={n} type="button" className={css} aria-pressed={length===n} onClick={()=>{setLength(n);setConfirmed(false);}}>{n} s</button>)}</div>
   <button type="button" className={css} disabled={!range} onClick={preview}>{uiText("Rever intervalo sugerido")}</button>
   <p className="max-h-36 overflow-auto whitespace-pre-wrap">{block?.text}</p>
   <label>{uiText("Título editorial")}<input className="w-full rounded border bg-background p-2" maxLength={120} value={title} onChange={e=>{setTitle(e.target.value);setConfirmed(false);}}/></label>
   <button type="button" className={css} onClick={()=>prepare(selected)}>{uiText("Preparar descrição a partir do texto")}</button>
   <label>{uiText("Descrição a rever")}<textarea className="w-full rounded border bg-background p-2" rows={4} value={description} onChange={e=>{setDescription(e.target.value);setConfirmed(false);}}/></label>
   <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{uiText("Confirmei o intervalo, nomes, contexto e texto com a gravação.")}</label>
   <button type="button" className={css} disabled={!confirmed||!range||!description.trim()||!title.trim()} onClick={exportBrief}>{uiText("Exportar ficha editorial")}</button>
  </>}
  {minutes&&<details><summary>{uiText("Minuta ou acta existente · consultar")}</summary><p className="whitespace-pre-wrap">{minutes}</p></details>}
  <p role="status">{status}</p>
  <p>{uiText("Não cria nem publica vídeos, não gera legendas sincronizadas e não envia dados adicionais a serviços de IA.")}</p>
 </details>;
}
