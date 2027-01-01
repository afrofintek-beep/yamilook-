import {useState} from 'react';
import {EditorialRundown} from './EditorialRundown';
import {uiText} from '@/i18n/ui-copy';
import {cleanBackstage,type BackstageKind} from './backstageProtocol';
export type BackstageLine={id:number;mine:boolean;text:string};
export function BackstagePanel({host,lines,cue,send}:{host:boolean;lines:BackstageLine[];cue:string;send:(kind:BackstageKind,text:string)=>Promise<boolean>}){
  const [draft,setDraft]=useState('');
  const [prompt,setPrompt]=useState('');
  const [size,setSize]=useState(24);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  async function submit(kind:BackstageKind,text:string){
    setBusy(true);setStatus('');
    try{const ok=await send(kind,cleanBackstage(text));setStatus(ok?uiText("Enviado para o canal privado"):uiText("Não foi possível enviar"));if(ok&&kind==='chat')setDraft('');}
    finally{setBusy(false);}
  }
  const css='min-h-11 rounded-lg bg-background p-2 text-foreground';
  return <section className="w-full min-w-0 rounded-xl border border-amber-400 bg-background p-3 text-foreground">
    <h3 className="font-semibold">{uiText("Bastidores · privado")}</h3>
    <p>{uiText("Apenas anfitrião e realizador. Não incluído no vídeo ou nas actas. Não partilhes este painel no ecrã.")}</p>
    <div role="log" aria-label={uiText("Mensagens de bastidores")} className="max-h-36 overflow-auto break-words">
      {lines.map(l=><p key={l.id}><strong>{l.mine?uiText("Eu"):host?uiText("Realizador"):uiText("Anfitrião")}: </strong>{l.text}</p>)}
    </div>
    <div className="flex flex-wrap gap-2"><input className={css+' flex-1 min-w-0'} maxLength={500} aria-label={uiText("Mensagem privada")} value={draft} onChange={e=>setDraft(e.target.value)}/>
      <button type="button" className={css+' border'} disabled={busy||!cleanBackstage(draft)} onClick={()=>void submit('chat',draft)}>{uiText("Enviar")}</button></div>
    <h3 className="mt-3 font-semibold">{uiText("Teleponto digital")}</h3>
    {host?<><label>{uiText("Tamanho do texto")} <input type="range" min={18} max={42} value={size} onChange={e=>setSize(Number(e.target.value))}/></label>
      <div role="status" className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black p-3 text-white" style={{fontSize:size}}>{cue||uiText("A aguardar indicação do realizador")}</div></>:<>
      <textarea className={css+' w-full'} rows={3} maxLength={500} aria-label={uiText("Texto do teleponto")} value={prompt} onChange={e=>setPrompt(e.target.value)}/>
      <div className="flex flex-wrap gap-2"><button type="button" className={css+' border'} disabled={busy||!cleanBackstage(prompt)} onClick={()=>void submit('cue',prompt)}>{uiText("Mostrar no teleponto")}</button>
      <button type="button" className={css+' border'} disabled={busy} onClick={()=>void submit('clear','')}>{uiText("Limpar teleponto")}</button>
      {['Faltam 5 minutos','Concluir a resposta','Próxima pergunta'].map(t=><button type="button" key={t} className={css+' border'} disabled={busy} onClick={()=>void submit('cue',uiText(t))}>{uiText(t)}</button>)}</div></>}
    {!host&&<EditorialRundown send={text=>send('cue',text)}/>}
    <p role="status">{status}</p>
  </section>;
}
