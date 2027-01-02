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
