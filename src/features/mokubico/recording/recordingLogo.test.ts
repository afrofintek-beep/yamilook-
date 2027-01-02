import {expect,it,vi} from 'vitest';
import {drawRecordingLogo} from './recordingLogo';

it.each([[720,1280],[1280,720]])('keeps complete logos inside %i × %i', (width,height)=>{
  for(const side of ['left','right'] as const)for(const scale of [.2,.32,.38]){
    const c={canvas:{width,height},save:vi.fn(),restore:vi.fn(),fillRect:vi.fn(),drawImage:vi.fn(),fillText:vi.fn()};
    const image={complete:true,naturalWidth:560,naturalHeight:376} as HTMLImageElement;
    const badge={complete:true,naturalWidth:120,naturalHeight:400} as HTMLImageElement;
    const ctx=c as unknown as CanvasRenderingContext2D;
    drawRecordingLogo(ctx,image,{side,scale,badge});
    expect(c.drawImage).toHaveBeenCalledTimes(2);
    expect(c.fillRect).not.toHaveBeenCalled();
    for(const call of c.drawImage.mock.calls){
      expect(call).toHaveLength(5);
      const [src,x,y,w,h]=call;
      expect(w/h).toBeCloseTo(src.naturalWidth/src.naturalHeight);
      expect(x).toBeGreaterThan(0);
      expect(y).toBeGreaterThan(0);
      expect(x+w).toBeLessThan(width);
      expect(y+h).toBeLessThan(height);
      expect(x<width/2).toBe(side==='left');
    }
    expect(c.restore).toHaveBeenCalledOnce();
    drawRecordingLogo(ctx,null);
    expect(c.fillRect).not.toHaveBeenCalled();
    expect(c.fillText).toHaveBeenCalledWith('yamilook',expect.any(Number),expect.any(Number),230);
  }
});

import {containedFrame} from './composition';
import {logoFrame} from './recordingLogo';

it.each([[1448,1392,1920,1080],[1448,600,720,1280],[390,500,1920,1080],[844,300,1080,1920],[720,1280,1920,1080],[1280,720,1080,1920]])(
  'anchors preview and recorded mark inside visible pixels of %ix%i / %ix%i',(w,h,sw,sh)=>{
    const frame=containedFrame({x:17,y:23,w,h},sw,sh);
    expect(frame.w/frame.h).toBeCloseTo(sw/sh);
    expect(frame.y+frame.h/2).toBeCloseTo(23+h/2);
    expect(frame.x+frame.w/2).toBeCloseTo(17+w/2);
    for(const side of ['left','right'] as const){
      const mark=logoFrame(frame,{side});
      expect(mark.x).toBeGreaterThan(frame.x);
      expect(mark.y).toBeGreaterThan(frame.y);
      expect(mark.x+mark.w).toBeLessThan(frame.x+frame.w);
      expect(mark.y+mark.h).toBeLessThan(frame.y+frame.h);
      const drawImage=vi.fn();
      drawRecordingLogo({canvas:{width:w,height:h},save:vi.fn(),restore:vi.fn(),drawImage} as unknown as CanvasRenderingContext2D,
        {complete:true,naturalWidth:560,naturalHeight:376} as HTMLImageElement,{side},frame);
      const [,x,y,dw,dh]=drawImage.mock.calls[0];
      expect(x).toBeCloseTo(mark.x+(mark.w-dw)/2);
      expect(y).toBeCloseTo(mark.y+(mark.h-dh)/2);
    }
  });
