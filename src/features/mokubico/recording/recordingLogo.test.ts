import { expect, it, vi } from 'vitest';
import { drawRecordingLogo } from './recordingLogo';

it.each([[720,1280],[1280,720]])('draws inside the top right corner of %i x %i without leaking blend state', (width,height) => {
  const ctx = { canvas:{width,height}, save:vi.fn(), restore:vi.fn(), fillRect:vi.fn(),
    drawImage:vi.fn(), fillText:vi.fn(), createRadialGradient:()=>({addColorStop:vi.fn()}) };
  const image = { complete:true, naturalWidth:560, naturalHeight:376 };
  drawRecordingLogo(ctx as unknown as CanvasRenderingContext2D, image as HTMLImageElement);
  expect(ctx.drawImage).toHaveBeenCalledWith(image,80,124,400,128,width-191,25,166,53);
  expect(ctx.restore).toHaveBeenCalledOnce();
  drawRecordingLogo(ctx as unknown as CanvasRenderingContext2D, null);
  expect(ctx.fillText).toHaveBeenCalledWith('yamilook',expect.any(Number),expect.any(Number),166);
  expect(ctx.restore).toHaveBeenCalledTimes(2);
});
