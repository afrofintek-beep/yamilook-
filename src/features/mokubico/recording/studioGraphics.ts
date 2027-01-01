import type { Frame } from './composition';

export function editorialText(value: string, max = 80) {
  return Array.from(value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0,max).join('');
}

export function drawStudioLabel(ctx: CanvasRenderingContext2D, frame: Frame, name: string) {
  const label = editorialText(name);
  if (!label || frame.w < 45 || frame.h < 35) return;
  const size = Math.max(7, Math.round(Math.min(frame.w*.065,frame.h*.10,ctx.canvas.width*.025)));
  const pad = Math.max(3, Math.round(size*.5));
  const h = size+2*pad;
  const x = frame.x+pad, y = frame.y+frame.h-h-pad;
  const w = frame.w-2*pad;
  ctx.save();
  try {
    ctx.fillStyle = 'rgba(16,62,54,.94)';
    ctx.fillRect(x,y,w,h);
    ctx.fillStyle = '#e8c77c';
    ctx.fillRect(x,y,Math.max(2,pad*.4),h);
    ctx.fillStyle = '#fff7e9';
    ctx.font = '600 '+size+'px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label,x+pad,y+h/2,w-2*pad);
  } finally { ctx.restore(); }
}

export function drawStudioTitle(ctx: CanvasRenderingContext2D, title: string) {
  const label = editorialText(title);
  if (!label) return;
  const {width:w,height:h}=ctx.canvas;
  const unit=Math.min(w,h), pad=Math.max(3,Math.round(unit*.035));
  const size=Math.max(7,Math.round(unit*.027));
  const width=Math.round(w*.55);
  ctx.save();
  try {
    ctx.fillStyle='rgba(16,62,54,.94)';
    ctx.fillRect(pad,pad,width,size*2+pad);
    ctx.fillStyle='#e8c77c';
    ctx.font='600 '+size+'px sans-serif';
    ctx.textAlign='left';ctx.textBaseline='middle';
    ctx.fillText('ONJANGO STUDIO',pad*2,pad+size*.65,width-pad*2);
    ctx.fillStyle='#fff7e9';
    ctx.fillText(label,pad*2,pad+size*1.65,width-pad*2);
  } finally { ctx.restore(); }
}
