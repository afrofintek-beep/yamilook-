import { editorialText } from './studioGraphics';
export type ProgramScene='cameras'|'opening'|'closing'|'media';
export type VisualAsset={url:string;kind:'image'|'video';element:HTMLImageElement|HTMLVideoElement};
export function validVisual(file:Pick<File,'type'|'size'>){
  return file.size>0 && file.size<=50*1024*1024 && ['image/jpeg','image/png','image/webp','video/mp4','video/webm'].includes(file.type);
}
export function drawScene(ctx:CanvasRenderingContext2D,scene:ProgramScene,title:string,asset:VisualAsset|null,closing:string,opening:string){
  if(scene==='cameras')return false;
  const {width:w,height:h}=ctx.canvas;
  ctx.save();
  try{
    ctx.fillStyle='#103e36';ctx.fillRect(0,0,w,h);
    if(scene==='media'){
      const el=asset?.element;
      const sw=el instanceof HTMLVideoElement?el.videoWidth:el instanceof HTMLImageElement?el.naturalWidth:0;
      const sh=el instanceof HTMLVideoElement?el.videoHeight:el instanceof HTMLImageElement?el.naturalHeight:0;
      if(!el||!sw||!sh)return false;
      const scale=Math.min(w/sw,h/sh);
      ctx.drawImage(el,(w-sw*scale)/2,(h-sh*scale)/2,sw*scale,sh*scale);
    }else{
      const u=Math.min(w,h);
      ctx.fillStyle='#e8c77c';ctx.fillRect(w*.12,h*.35,w*.76,Math.max(2,u*.006));
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='600 '+Math.max(8,Math.round(u*.045))+'px sans-serif';
      ctx.fillText('ONJANGO STUDIO',w/2,h*.27,w*.85);
      ctx.fillStyle='#fff7e9';ctx.font='600 '+Math.max(10,Math.round(u*.065))+'px sans-serif';
      ctx.fillText(editorialText(title)||'ONJANGO STUDIO',w/2,h*.48,w*.85);
      ctx.font='400 '+Math.max(8,Math.round(u*.035))+'px sans-serif';
      ctx.fillText(scene==='opening'?opening:closing,w/2,h*.65,w*.85);
    }
    return true;
  }finally{ctx.restore();}
}
