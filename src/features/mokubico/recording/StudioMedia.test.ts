import {describe,it,expect,vi} from 'vitest';
import {validVisual,drawScene} from './StudioMedia';
describe('Studio media',()=>{
 it('admits bounded supported image and video files',()=>{expect(validVisual({type:'image/png',size:1024})).toBe(true);expect(validVisual({type:'video/mp4',size:1024})).toBe(true);});
 it('rejects empty, oversized and active document formats',()=>{expect(validVisual({type:'image/png',size:0})).toBe(false);expect(validVisual({type:'video/mp4',size:51*1024*1024})).toBe(false);expect(validVisual({type:'image/svg+xml',size:1024})).toBe(false);});
 it('leaves camera composition untouched',()=>{const ctx={save:vi.fn()} as unknown as CanvasRenderingContext2D;expect(drawScene(ctx,'cameras','',null,'','')).toBe(false);expect(ctx.save).not.toHaveBeenCalled();});
 it('draws opening and closing text and restores context',()=>{const c={canvas:{width:1280,height:720},save:vi.fn(),restore:vi.fn(),fillRect:vi.fn(),fillText:vi.fn()};const ctx=c as unknown as CanvasRenderingContext2D;expect(drawScene(ctx,'opening','Conversas',null,'Obrigado','Bem-vindos')).toBe(true);expect(drawScene(ctx,'closing','Conversas',null,'Obrigado','Bem-vindos')).toBe(true);expect(c.fillText.mock.calls.map(x=>x[0])).toEqual(['ONJANGO STUDIO','Conversas','Bem-vindos','ONJANGO STUDIO','Conversas','Obrigado']);expect(c.restore).toHaveBeenCalledTimes(2);});
});
