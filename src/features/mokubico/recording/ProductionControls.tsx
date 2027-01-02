import { useEffect, useState } from 'react';
import type { Source } from './composition';
import type { Action, DeskState, Titles } from './productionProtocol';
import { validVisual, type MediaLayout, type ProgramScene } from './StudioMedia';
import { emptyGraphics } from './studioGraphics';

const scenes={cameras:'Câmaras',opening:'Abertura',media:'Multimédia',closing:'Encerramento'};
type Props={uploaded:File|null;panel:string;info:DeskState;sources:Source[];busy:boolean;submit:(action:Action|File)=>Promise<void>};
export function ProductionControls({panel,info,sources,busy,uploaded,submit}:Props){
  const [rights,setRights]=useState(false);
  const [file,pick]=useState<File|null>(null);
  const [error,warn]=useState('');
  const [preview,setPreview]=useState('');
  const [scene,select]=useState<ProgramScene>('media');
  const [layout,arrange]=useState<MediaLayout>('split');
  const [camera,focus]=useState('');
  const [fade,setFade]=useState(false);
  const [volume,setVolume]=useState(.5);
  const [titles,edit]=useState<Titles>({...emptyGraphics,side:'right',scale:.32});
  useEffect(()=>{
    if(!file){setPreview('');return;}
    const url=URL.createObjectURL(file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  useEffect(()=>{setVolume(info.volume);},[info.asset,info.volume]);
  useEffect(()=>{if(uploaded&&uploaded===file){pick(null);setRights(false);select('media');}},[file,uploaded]);
  const cameras=sources.filter(s=>!s.screen);
  const showCamera=scene==='media'&&layout!=='full';
  const ready=info.video&&!info.loading&&!busy;
  const take=(target:ProgramScene)=>submit({kind:'scene',scene:target,layout,fade,asset:info.asset,
    camera:target==='media'&&showCamera?camera:''});
  const media=panel==='Multimédia';
  const graphics=panel==='Grafismos';
  return <>
    <p className="oj-signal">{info.video?'A gravar · '+scenes[info.scene]:'Sem gravação de vídeo'} · {info.portrait?'9:16':'16:9'}</p>
    {!info.video&&<p>Podes preparar o programa. Para pôr uma cena no ar, o anfitrião deve seleccionar «Áudio e vídeo» e gravar com as autorizações da sala.</p>}
    {media&&<>
      <label><input type="checkbox" disabled={busy} checked={rights} onChange={e=>{setRights(e.target.checked);pick(null);warn('');}}/> Tenho autorização para usar este conteúdo.</label>
      <label>Fotografia ou vídeo do dispositivo
        <input type="file" disabled={busy||!rights} accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={e=>{
          const next=e.target.files?.[0];e.target.value='';
          if(!next)return;
          const ok=validVisual(next);pick(ok?next:null);
          warn(ok?'':'Ficheiro incompatível. Exporta a fotografia como JPEG ou o vídeo como MP4, até 50 MB.');
        }}/>
      </label>
      <small>JPEG, PNG, WebP, MP4 ou WebM · até 50 MB</small>
      {error&&<p role="alert">{error}</p>}
      {file&&preview&&<div>
        {file.type.startsWith('video/')?<video src={preview} controls muted playsInline preload="metadata"/>:<img src={preview} alt="Prévia local do ficheiro"/>}
        <p>{file.name} · prévia local</p>
        <button type="button" disabled={!rights||busy||info.loading||info.scene==='media'} onClick={()=>void submit(file)}>Enviar para o anfitrião</button>
        <button type="button" disabled={busy} onClick={()=>pick(null)}>Cancelar selecção</button>
      </div>}
      <p>{info.loading?'A preparar…':info.kind==='image'?'Fotografia preparada no computador':info.kind==='video'?'Vídeo preparado no computador':'Sem ficheiro no computador'}</p>
      {info.scene==='media'&&<p>Volta às câmaras antes de substituir o ficheiro.</p>}
      <label>Próxima cena<select value={scene} onChange={e=>select(e.target.value as ProgramScene)}>
        {Object.entries(scenes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></label>
      {scene==='media'&&<label>Composição<select value={layout} onChange={e=>arrange(e.target.value as MediaLayout)}>
        <option value="split">{info.portrait?'Conteúdo em cima e câmara em baixo':'Conteúdo e câmara lado a lado'}</option>
        <option value="pip">Câmara em janela</option><option value="full">Só multimédia</option>
      </select></label>}
      {showCamera&&<label>Câmara no programa<select value={camera} onChange={e=>focus(e.target.value)}>
        <option value="">Orador automático</option>
        {camera&&!cameras.some(s=>s.key===camera)&&<option value={camera}>Câmara indisponível</option>}
        {cameras.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}
      </select></label>}
      <label><input type="checkbox" checked={fade} onChange={e=>setFade(e.target.checked)}/> Entrada gradual · 0,4 s</label>
      <button className="oj-gold" type="button" disabled={!ready||(scene==='media'&&(!info.asset||!!file))||!!(showCamera&&camera&&!cameras.some(s=>s.key===camera))} onClick={()=>void take(scene)}>Aplicar cena ao programa</button>
      {info.kind==='video'&&<>
        {info.scene==='media'&&<div className="flex flex-wrap gap-2">
          {(['play','pause','restart'] as const).map((command,i)=><button key={command} type="button" disabled={!ready} onClick={()=>void submit({kind:'playback',command,asset:info.asset})}>{['Reproduzir','Pausar vídeo','Recomeçar'][i]}</button>)}
        </div>}
        <label>Volume do vídeo · {Math.round(volume*100)}%<input type="range" min="0" max="1" step=".05" value={volume} onChange={e=>setVolume(Number(e.target.value))}/></label>
        <button type="button" disabled={busy} onClick={()=>void submit({kind:'audio',asset:info.asset,on:true,volume})}>{info.sound?'Aplicar volume':'Incluir som do vídeo'}</button>
        {info.sound&&<button type="button" disabled={busy} onClick={()=>void submit({kind:'audio',asset:info.asset,on:false,volume})}>Retirar som do vídeo</button>}
      </>}
    </>}
    {graphics&&<>
      {([['title','Título do programa'],['subtitle','Subtítulo'],['caption','Nome e cargo'],['ticker','Faixa de notícias'],['sponsor','Patrocinador']] as const).map(([key,label])=>
        <label key={key}>{label}<input type="text" value={titles[key]} maxLength={key==='ticker'?160:80} onChange={e=>edit({...titles,[key]:e.target.value})}/></label>)}
      {([['names','Nomes dos participantes'],['clock','Hora de Luanda'],['recording','Indicador A GRAVAR']] as const).map(([key,label])=>
        <label key={key}><input type="checkbox" checked={titles[key]} onChange={e=>edit({...titles,[key]:e.target.checked})}/> {label}</label>)}
      <label>Logótipo YAMILOOK<select value={titles.side} onChange={e=>edit({...titles,side:e.target.value==='left'?'left':'right'})}>
        <option value="right">Superior direito</option><option value="left">Superior esquerdo</option>
      </select></label>
      <label>Tamanho da marca<input type="range" min=".2" max=".38" step=".01" value={titles.scale} onChange={e=>edit({...titles,scale:Number(e.target.value)})}/></label>
      <button type="button" className="oj-gold" disabled={busy} onClick={()=>void submit({kind:'graphics',value:titles})}>Aplicar grafismos</button>
      <button type="button" disabled={busy} onClick={()=>void submit({kind:'graphics',value:null})}>Retirar grafismos</button>
    </>}
    {info.scene!=='cameras'&&<button type="button" disabled={!ready} onClick={()=>void take('cameras')}>Voltar às câmaras</button>}
  </>;
}
