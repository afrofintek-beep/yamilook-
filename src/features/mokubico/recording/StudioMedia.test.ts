import {describe,it,expect,vi} from 'vitest';
import {validVisual,drawScene,mediaFrames} from './StudioMedia';
describe('Studio media',()=>{
 it('admits bounded supported image and video files',()=>{expect(validVisual({type:'image/png',size:1024})).toBe(true);expect(validVisual({type:'video/mp4',size:1024})).toBe(true);});
 it('rejects empty, oversized and active document formats',()=>{expect(validVisual({type:'image/png',size:0})).toBe(false);expect(validVisual({type:'video/mp4',size:51*1024*1024})).toBe(false);expect(validVisual({type:'image/svg+xml',size:1024})).toBe(false);});
 it('leaves camera composition untouched',()=>{const ctx={save:vi.fn()} as unknown as CanvasRenderingContext2D;expect(drawScene(ctx,'cameras','',null,'','')).toBe(false);expect(ctx.save).not.toHaveBeenCalled();});
 it('draws opening and closing text and restores context',()=>{const c={canvas:{width:1280,height:720},save:vi.fn(),restore:vi.fn(),fillRect:vi.fn(),fillText:vi.fn()};const ctx=c as unknown as CanvasRenderingContext2D;expect(drawScene(ctx,'opening','Conversas',null,'Obrigado','Bem-vindos')).toBe(true);expect(drawScene(ctx,'closing','Conversas',null,'Obrigado','Bem-vindos')).toBe(true);expect(c.fillText.mock.calls.map(x=>x[0])).toEqual(['ONJANGO STUDIO','Conversas','Bem-vindos','ONJANGO STUDIO','Conversas','Obrigado']);expect(c.restore).toHaveBeenCalledTimes(2);});
});

it('places camera beside media in landscape and below in portrait',()=>{
 const h=mediaFrames(1280,720,'split',true);expect(h.media.w+h.camera!.w).toBe(1280);expect(h.camera!.x).toBe(h.media.w);expect(h.camera!.h).toBe(720);
 const v=mediaFrames(720,1280,'split',true);expect(v.media.h+v.camera!.h).toBe(1280);expect(v.camera!.y).toBe(v.media.h);expect(v.camera!.w).toBe(720);
});
it.each([[1280,720],[720,1280]])('keeps inset camera inside %i x %i', (w,h)=>{
 const r=mediaFrames(w,h,'pip',true);expect(r.camera!.x+r.camera!.w).toBeLessThanOrEqual(w);expect(r.camera!.y+r.camera!.h).toBeLessThanOrEqual(h);
 expect(mediaFrames(w,h,'split',false)).toEqual({media:{x:0,y:0,w,h},camera:null});
 expect(mediaFrames(w,h,'full',true).camera).toBeNull();
});
