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
      // Preserve the entire official asset; never crop the wordmark or wave.
      ctx.globalCompositeOperation = 'screen';
      const imageWidth = Math.round(unit * .32);
      const imageHeight = Math.round(imageWidth * logo.naturalHeight / logo.naturalWidth);
      const scale = Math.min(1, (height - 2 * pad) / imageHeight);
      const dw = Math.round(imageWidth * scale), dh = Math.round(imageHeight * scale);
      ctx.drawImage(logo, width - pad - dw, pad, dw, dh);
    } else {
      ctx.fillStyle = '#fff';
      ctx.font = '600 ' + Math.round(h*.67) + 'px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText('yamilook', x+w/2, pad+h/2,w);
    }
  } finally { ctx.restore(); }
}
