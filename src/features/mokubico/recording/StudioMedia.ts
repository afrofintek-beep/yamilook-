import {studioPalette} from './studioPalette';
import { containedFrame, type Frame } from './composition';
import { editorialText } from './studioGraphics';
export type MediaLayout='split'|'pip'|'full';
export function mediaFrames(w:number,h:number,layout:MediaLayout,hasCamera:boolean):{media:Frame;camera:Frame|null}{
 const full={x:0,y:0,w,h};
 if(!hasCamera||layout==='full')return {media:full,camera:null};
 if(layout==='pip'){
  const cw=Math.round(w*.32),ch=Math.round(h*.28),pad=Math.round(Math.min(w,h)*.035);
  return {media:full,camera:{x:w-cw-pad,y:h-ch-pad,w:cw,h:ch}};
 }
 if(h>w){const main=Math.round(h*.62);return {media:{x:0,y:0,w,h:main},camera:{x:0,y:main,w,h:h-main}};}
 const main=Math.round(w*.68);return {media:{x:0,y:0,w:main,h},camera:{x:main,y:0,w:w-main,h}};
}
export type ProgramScene='cameras'|'opening'|'closing'|'media';
export type VisualAsset={url:string;kind:'image'|'video';element:HTMLImageElement|HTMLVideoElement};
export function validVisual(file:Pick<File,'type'|'size'>){
  return file.size>0 && file.size<=50*1024*1024 && ['image/jpeg','image/png','image/webp','video/mp4','video/webm'].includes(file.type);
}
export function visualFrame(el:VisualAsset['element'],box:Frame) {
  return el instanceof HTMLVideoElement ? containedFrame(box,el.videoWidth,el.videoHeight)
    : containedFrame(box,el.naturalWidth,el.naturalHeight);
}
export function drawScene(ctx:CanvasRenderingContext2D,scene:ProgramScene,title:string,asset:VisualAsset|null,closing:string,opening:string,frame?:Frame){
  if(scene==='cameras')return false;
  const {width:w,height:h}=ctx.canvas;
  ctx.save();
  try{
    ctx.fillStyle=studioPalette.background;ctx.fillRect(0,0,w,h);
    if(scene==='media'){
      const el=asset?.element;
      const sw=el instanceof HTMLVideoElement?el.videoWidth:el instanceof HTMLImageElement?el.naturalWidth:0;
      const sh=el instanceof HTMLVideoElement?el.videoHeight:el instanceof HTMLImageElement?el.naturalHeight:0;
      if(!el||!sw||!sh)return false;
      const box=frame??{x:0,y:0,w,h};
      const rect=visualFrame(el,box);
      ctx.drawImage(el,rect.x,rect.y,rect.w,rect.h);
    }else{
      const u=Math.min(w,h);
      ctx.fillStyle=studioPalette.gold;ctx.fillRect(w*.12,h*.35,w*.76,Math.max(2,u*.006));
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='600 '+Math.max(8,Math.round(u*.045))+'px sans-serif';
      ctx.fillText('ONJANGO STUDIO',w/2,h*.27,w*.85);
      ctx.fillStyle=studioPalette.text;ctx.font='600 '+Math.max(10,Math.round(u*.065))+'px sans-serif';
      ctx.fillText(editorialText(title)||'ONJANGO STUDIO',w/2,h*.48,w*.85);
      ctx.font='400 '+Math.max(8,Math.round(u*.035))+'px sans-serif';
      ctx.fillText(scene==='opening'?opening:closing,w/2,h*.65,w*.85);
    }
    return true;
  }finally{ctx.restore();}
}
