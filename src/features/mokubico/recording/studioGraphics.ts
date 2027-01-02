import {studioPalette} from './studioPalette';
import type { Frame } from './composition';

export function editorialText(value: string, max = 80) {
  return Array.from(value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0,max).join('');
}

export function drawStudioLabel(ctx: CanvasRenderingContext2D, frame: Frame, name: string, graphics?: Graphics) {
  const unit=Math.min(ctx.canvas.width,ctx.canvas.height);
  const inset=graphics?.caption ? .18:graphics?.sponsor ? .13:graphics?.ticker ? .055:0;
  frame={...frame,h:Math.min(frame.h,ctx.canvas.height-unit*inset-frame.y)};
  const label = editorialText(name);
  if (!label || frame.w < 45 || frame.h < 35) return;
  const size = Math.max(7, Math.round(Math.min(frame.w*.065,frame.h*.10,ctx.canvas.width*.025)));
  const pad = Math.max(3, Math.round(size*.5));
  const h = size+2*pad;
  const x = frame.x+pad, y = frame.y+frame.h-h-pad;
  const w = frame.w-2*pad;
  ctx.save();
  try {
    ctx.fillStyle = studioPalette.overlay;
    ctx.fillRect(x,y,w,h);
    ctx.fillStyle = studioPalette.gold;
    ctx.fillRect(x,y,Math.max(2,pad*.4),h);
    ctx.fillStyle = studioPalette.text;
    ctx.font = '600 '+size+'px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label,x+pad,y+h/2,w-2*pad);
  } finally { ctx.restore(); }
}

export function drawStudioTitle(ctx: CanvasRenderingContext2D, title: string, right=false) {
  const label = editorialText(title);
  if (!label) return;
  const {width:w,height:h}=ctx.canvas;
  const unit=Math.min(w,h), pad=Math.max(3,Math.round(unit*.035));
  const size=Math.max(7,Math.round(unit*.027));
  const width=Math.round(w*.55);
  ctx.save();
  try {
    if(right)ctx.translate(w-width-2*pad,0);
    ctx.fillStyle=studioPalette.overlay;
    ctx.fillRect(pad,pad,width,size*2+pad);
    ctx.fillStyle=studioPalette.gold;
    ctx.font='600 '+size+'px sans-serif';
    ctx.textAlign='left';ctx.textBaseline='middle';
    ctx.fillText('ONJANGO STUDIO',pad*2,pad+size*.65,width-pad*2);
    ctx.fillStyle=studioPalette.text;
    ctx.fillText(label,pad*2,pad+size*1.65,width-pad*2);
  } finally { ctx.restore(); }
}

export type Graphics = import('./recordingLogo').Branding & {title:string;subtitle:string;names:boolean;caption:string;ticker:string;sponsor:string;clock:boolean;recording:boolean};
export const emptyGraphics:Graphics={title:'',subtitle:'',names:false,caption:'',ticker:'',sponsor:'',clock:false,recording:false};
export function drawGraphics(ctx:CanvasRenderingContext2D,g:Graphics,now=Date.now()){
 const {width:w,height:h}=ctx.canvas,u=Math.min(w,h),pad=Math.round(u*.035),size=Math.max(8,Math.round(u*.026));
 ctx.save();
 try{
  ctx.font='600 '+size+'px sans-serif';ctx.textAlign='left';ctx.textBaseline='middle';
  function line(value:string,x:number,y:number,width:number){
   const label=editorialText(value,160);if(!label)return;
   ctx.fillStyle=studioPalette.panel;ctx.fillRect(x,y,width,size*1.8);
   ctx.fillStyle=studioPalette.gold;ctx.fillRect(x,y,Math.max(2,pad*.16),size*1.8);
   ctx.fillStyle=studioPalette.text;ctx.fillText(label,x+pad,y+size*.9,width-pad*2);
  }
  const left=g.side==='left', start=left?w*.45-pad:pad;
  if(g.title)drawStudioTitle(ctx,g.title,left);
  line(g.subtitle,start,pad+size*2+pad,w*.55);
  line(g.caption,pad,h-size*5-pad,w-2*pad);
  line(g.sponsor,pad,h-size*3-pad,w*.55);
  if(g.recording||g.clock)line([g.recording?'● A GRAVAR':'',g.clock?new Date(now).toLocaleString('pt-PT',{timeZone:'Africa/Luanda'}):''].filter(Boolean).join(' · '),start,pad+size*4+pad,w*.55);
  const ticker=editorialText(g.ticker,160);
  if(ticker){const y=h-size*1.8;ctx.fillStyle=studioPalette.panel;ctx.fillRect(0,y,w,size*1.8);ctx.fillStyle=studioPalette.text;const tw=ctx.measureText(ticker).width;ctx.fillText(ticker,w-(now/25%(w+tw)),y+size*.9);}
 }finally{ctx.restore();}
}
