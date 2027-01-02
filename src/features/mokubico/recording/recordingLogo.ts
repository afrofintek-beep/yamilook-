import type { Frame } from './composition';
export type Branding = {
  side?: 'left' | 'right';
  scale?: number;
  badge?: HTMLImageElement;
};

export function logoFrame(frame:Frame,brand:Branding={}):Frame {
  const unit=Math.min(frame.w,frame.h);
  const w=Math.round(unit*Math.min(.38,Math.max(.2,brand.scale??.32)));
  const pad=Math.round(unit*.035);
  return {x:frame.x+(brand.side==='left'?pad:frame.w-pad-w),y:frame.y+pad,w,h:Math.round(w*.68)};
}

export function drawRecordingLogo(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, brand: Branding = {},
  frame:Frame={x:0,y:0,w:ctx.canvas.width,h:ctx.canvas.height}) {
  const unit=Math.min(frame.w,frame.h);
  const {x,y:pad,w,h}=logoFrame(frame,brand);
  function contain(image: HTMLImageElement, y: number, limit: number) {
    const ratio = Math.min(w/image.naturalWidth,limit/image.naturalHeight);
    const dw=image.naturalWidth*ratio, dh=image.naturalHeight*ratio;
    ctx.drawImage(image,x+(w-dw)/2,y+(limit-dh)/2,dw,dh);
  }
  ctx.save();
  try {
    // Composite the official dark wordmark directly over the video, without a backing plate.
    if (logo?.complete && logo.naturalWidth && logo.naturalHeight) {
      ctx.globalCompositeOperation='screen';
      contain(logo,pad,h);
    } else {
      ctx.fillStyle='#fff';
      ctx.font='600 '+Math.round(w*.15)+'px sans-serif';
      ctx.textBaseline='middle';
      ctx.textAlign='center';
      ctx.fillText('yamilook',x+w/2,pad+h/2,w);
    }
    const image=brand.badge;
    if(image?.complete && image.naturalWidth && image.naturalHeight){
      ctx.globalCompositeOperation='source-over';
      contain(image,pad+h+unit*.01,unit*.1);
    }
  } finally { ctx.restore(); }
}
