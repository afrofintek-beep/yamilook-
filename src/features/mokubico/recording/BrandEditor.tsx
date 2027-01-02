import {studioPalette} from './studioPalette';
import {useRef,useEffect,useState} from 'react';
import {drawRecordingLogo} from './recordingLogo';
import {drawGraphics,drawStudioLabel,type Graphics} from './studioGraphics';

type Props = {
  value: Graphics;
  edit: (patch: Partial<Graphics>)=>void;
  portrait: boolean;
  logo: {current: HTMLImageElement|null};
};

export function BrandEditor({value,edit,portrait,logo}:Props){
  const canvas=useRef<HTMLCanvasElement>(null);
  const version=useRef(0);
  const [status,message]=useState('');
  useEffect(()=>()=>{
    version.current++;
  },[]);
  useEffect(()=>{
    const el=canvas.current, ctx=el?.getContext('2d');
    if(!el||!ctx)return;
    function paintPreview(){
      if(!el||!ctx)return;
      ctx.fillStyle=studioPalette.panel;
      ctx.fillRect(0,0,el.width,el.height);
      if(value.names)drawStudioLabel(ctx,{x:0,y:0,w:el.width,h:el.height},'Participante',value);
      drawGraphics(ctx,value);
      drawRecordingLogo(ctx,logo.current,value);
    }
    paintPreview();
    const timer=setInterval(paintPreview,100);
    return ()=>clearInterval(timer);
  },[value,portrait,logo]);
  async function load(file:File){
    const id=++version.current;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024){
      message('Selecciona PNG, JPEG ou WebP até 2 MB.');
      return;
    }
    const url=URL.createObjectURL(file);
    try{
      message('A abrir imagem…');
      const image=new Image();
      image.src=url;
      await image.decode();
      if(id!==version.current)return;
      if(!image.naturalWidth||!image.naturalHeight||Math.max(image.naturalWidth,image.naturalHeight)>4096)throw Error();
      edit({badge:image});
      message('');
    }catch{
      if(id===version.current)message('Imagem inválida ou superior a 4096 píxeis por lado.');
    }finally{URL.revokeObjectURL(url);}
  }
  return <>
    <p>Pré-visualização · fundo ilustrativo</p>
    <canvas ref={canvas} width={portrait?720:1280} height={portrait?1280:720}
      className="mx-auto max-h-64 max-w-full rounded border" aria-label="Pré-visualização dos grafismos"/>
    <label className="block">Posição YAMILOOK
      <select className="ml-2" value={value.side??'right'} onChange={e=>edit({side:e.target.value==='left'?'left':'right'})}>
        <option value="right">Topo direito</option><option value="left">Topo esquerdo</option>
      </select>
    </label>
    <label className="block">Dimensão YAMILOOK
      <input className="w-full" type="range" min=".20" max=".38" step=".01" value={value.scale??.32} onChange={e=>edit({scale:Number(e.target.value)})}/>
    </label>
    <label className="block">Logótipo autorizado do patrocinador
      <input className="block w-full" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
        const file=e.target.files?.[0];e.target.value='';if(file)void load(file);
      }}/>
    </label>
    <small role="status">{status||'PNG, JPEG ou WebP até 2 MB · utilização local'}</small>
    {value.badge&&<button type="button" onClick={()=>{version.current++;message('');edit({badge:undefined});}}>Retirar logótipo do patrocinador</button>}
  </>;
}
