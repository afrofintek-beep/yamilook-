import {useEffect,useRef,useState} from 'react';
import {appLanguages} from '@/i18n/afroloc-languages';
import {uiText} from '@/i18n/ui-copy';
import {makeVtt,type Cue,type SubtitleMode} from './subtitles';
import type {Clip} from './archive';

export function StudioMultilingual({clip,transcript}:{clip:Clip;transcript:string}){
 const [url,setUrl]=useState(''),[track,setTrack]=useState('');
 const [duration,setDuration]=useState(0),[cues,setCues]=useState<Cue[]>([]);
 const [language,setLanguage]=useState('en'),[mode,setMode]=useState<SubtitleMode>('bilingual');
 const [reviewed,setReviewed]=useState(false),[status,setStatus]=useState('');
 const player=useRef<HTMLVideoElement>(null);
 useEffect(()=>{const u=URL.createObjectURL(clip.blob);setUrl(u);return()=>URL.revokeObjectURL(u);},[clip.blob]);
 useEffect(()=>()=>{if(track)URL.revokeObjectURL(track);},[track]);
 function invalidate(){setReviewed(false);setTrack('');setStatus('');}
 function update(id:string,patch:Partial<Cue>){setCues(old=>old.map(c=>c.id===id?{...c,...patch}:c));invalidate();}
 function add(){
  const v=player.current;if(!v||!Number.isFinite(duration)||duration<=0||cues.length>=1000)return;
  const start=Math.floor(v.currentTime*1000),end=Math.min(start+3000,Math.floor(duration*1000));
  if(end<=start)return;
  setCues(old=>[...old,{id:crypto.randomUUID(),start,end,original:'',translated:''}]);invalidate();
 }
 function build(download:boolean){
  try{
   if(download&&!reviewed)return;
   const text=makeVtt(cues,duration,mode),u=URL.createObjectURL(new Blob([text],{type:'text/vtt;charset=utf-8'}));
   if(download){const a=document.createElement('a');a.href=u;a.download='ONJANGO-'+(mode==='original'?'pt-AO':mode==='bilingual'?'pt-AO-'+language:language)+'.vtt';a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}
   else setTrack(u);
   setStatus(uiText(download?"Exportação solicitada. Confirma o ficheiro no dispositivo.":"Pré-visualização preparada"));
  }catch{setStatus(uiText("Confirma os tempos, textos e ausência de sobreposições."));}
 }
 const css='min-h-11 rounded-lg border bg-background p-2 text-foreground';
 return <details className="rounded-lg border p-3">
  <summary className="font-semibold">{uiText("ONJANGO STUDIO MULTILINGUAL · piloto")}</summary>
  <p>{uiText("Legendas manuais revistas com a gravação. A transcrição existente não tem tempos por frase. Não há tradução automática ou dobragem nesta versão.")}</p>
  <video ref={player} src={url} controls playsInline preload="metadata" className="w-full max-h-60" onLoadedMetadata={e=>setDuration(e.currentTarget.duration)} onDurationChange={e=>setDuration(e.currentTarget.duration)}>
   {track&&<track key={track} kind="subtitles" src={track} srcLang={mode==='original'?'pt-AO':language} label={uiText("Legendas em revisão")} default/>}
  </video>
  <details><summary>{uiText("Consultar transcrição de referência")}</summary><p className="max-h-48 overflow-auto whitespace-pre-wrap">{transcript}</p></details>
  <label>{uiText("Língua de tradução")}<select className={css} value={language} onChange={e=>{setLanguage(e.target.value);setCues(old=>old.map(c=>({...c,translated:''})));invalidate();}}>
   {appLanguages.map(l=><option key={l.code} value={l.code}>{l.nativeName}</option>)}
  </select></label>
  <label>{uiText("Formato das legendas")}<select className={css} value={mode} onChange={e=>{setMode(e.target.value as SubtitleMode);invalidate();}}>
   <option value="original">{uiText("Português de Angola")}</option><option value="translated">{uiText("Tradução")}</option><option value="bilingual">{uiText("Bilingue")}</option>
  </select></label>
  <button type="button" className={css} onClick={add} disabled={!Number.isFinite(duration)||duration<=0||cues.length>=1000}>{uiText("Adicionar legenda no tempo actual")}</button>
  {cues.map((c,i)=><div key={c.id} className="my-2 grid gap-2 rounded border p-2">
   <strong>{uiText("Legenda")} {i+1}</strong>
   <label>{uiText("Início (segundos)")}<input className={css} type="number" min={0} step=".001" value={c.start/1000} onChange={e=>update(c.id,{start:Math.round(Number(e.target.value)*1000)})}/></label>
   <label>{uiText("Fim (segundos)")}<input className={css} type="number" min={0} step=".001" value={c.end/1000} onChange={e=>update(c.id,{end:Math.round(Number(e.target.value)*1000)})}/></label>
   <label>{uiText("Texto original")}<textarea className={css+' w-full'} maxLength={500} value={c.original} onChange={e=>update(c.id,{original:e.target.value})}/></label>
   <label>{uiText("Tradução revista")}<textarea dir="auto" className={css+' w-full'} maxLength={500} value={c.translated} onChange={e=>update(c.id,{translated:e.target.value})}/></label>
   <button type="button" className={css} onClick={()=>{setCues(old=>old.filter(x=>x.id!==c.id));invalidate();}}>{uiText("Remover legenda")}</button>
  </div>)}
  <button type="button" className={css} disabled={!cues.length} onClick={()=>build(false)}>{uiText("Pré-visualizar legendas")}</button>
  <label className="block"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>{uiText("Confirmei os tempos, nomes próprios, negações, tradução e autorização de utilização.")}</label>
  <button type="button" className={css} disabled={!reviewed||!cues.length} onClick={()=>build(true)}>{uiText("Exportar legendas WebVTT")}</button>
  <p role="status">{status}</p><p>{uiText("As legendas são um ficheiro separado. O original não é alterado. Rascunho em memória: exporta antes de fechar.")}</p>
 </details>;
}
