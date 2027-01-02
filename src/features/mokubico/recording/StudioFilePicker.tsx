import {useRef,useState} from 'react';
import {uiText} from '@/i18n/ui-copy';

export function StudioFilePicker({prepared,choose,remove}:{
  prepared:boolean; choose:(file:File)=>void; remove:()=>void;
}){
  const [replacing,setReplacing]=useState(false);
  const [rights,setRights]=useState(false);
  const picker=useRef<HTMLInputElement>(null);
  const button='min-h-11 flex-auto rounded-lg border px-3 py-2';
  return <div className="w-full min-w-0 space-y-2">
    {prepared&&!replacing?<div className="flex flex-wrap gap-2">
      <button type="button" className={button+' border-amber-400 text-amber-300'} onClick={()=>setReplacing(true)}>{uiText("Trocar ficheiro")}</button>
      <button type="button" className={button} onClick={remove}>{uiText("Remover da pré-visualização")}</button>
    </div>:<>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={rights} onChange={e=>setRights(e.target.checked)}/>
        {prepared?uiText("Tenho autorização para utilizar o novo ficheiro."):uiText("Tenho autorização para utilizar este conteúdo.")}
      </label>
      <input hidden ref={picker} aria-label={uiText("Carregar ficheiro multimédia")} type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" disabled={!rights}
        onChange={e=>{
          const file=e.currentTarget.files?.[0];
          e.currentTarget.value='';
          if(file&&rights)choose(file);
        }}/>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button+' border-amber-400 text-amber-300'} disabled={!rights}
          onClick={()=>picker.current?.click()}>{uiText("Escolher ficheiro")}</button>
        {prepared&&<button type="button" className={button} onClick={()=>{setRights(false);setReplacing(false);}}>{uiText("Cancelar troca")}</button>}
      </div>
      {!rights&&<p>{uiText("Assinala a autorização para escolher um ficheiro.")}</p>}
    </>}
  </div>;
}
