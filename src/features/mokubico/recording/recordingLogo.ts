/** Keep the official white wordmark and gold wave in the encoded frame. */
export function drawRecordingLogo(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null) {
  const {width, height} = ctx.canvas;
  const unit = Math.min(width, height);
  const w = Math.round(unit * .23);
  const h = Math.round(w * 128 / 400);
  const pad = Math.round(unit * .035);
  const x = width - pad - w;
  ctx.save();
  try {
    const shade = ctx.createRadialGradient(x+w/2, pad+h/2, 0, x+w/2, pad+h/2, w*.78);
    shade.addColorStop(0,'rgba(0,0,0,.66)');
    shade.addColorStop(.62,'rgba(0,0,0,.52)');
    shade.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(x-w*.3,0,w*1.6,pad+h/2+w*.8);
    if (logo?.complete && logo.naturalWidth && logo.naturalHeight) {
      // Skip the black margins of the 560 × 376 source, preserving the full mark.
      ctx.globalCompositeOperation = 'screen';
      ctx.drawImage(logo, logo.naturalWidth*80/560, logo.naturalHeight*124/376,
        logo.naturalWidth*400/560, logo.naturalHeight*128/376, x,pad,w,h);
    } else {
      ctx.fillStyle = '#fff';
      ctx.font = '600 ' + Math.round(h*.67) + 'px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText('yamilook', x+w/2, pad+h/2,w);
    }
  } finally { ctx.restore(); }
}
