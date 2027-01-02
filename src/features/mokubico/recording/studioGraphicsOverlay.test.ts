import {it,expect,vi} from 'vitest';
import {drawGraphics,emptyGraphics} from './studioGraphics';
it('draws only explicitly enabled graphics and restores canvas state',()=>{
 const c={canvas:{width:720,height:1280},save:vi.fn(),restore:vi.fn(),fillRect:vi.fn(),fillText:vi.fn(),measureText:()=>({width:100})};
 const ctx=c as unknown as CanvasRenderingContext2D;
 drawGraphics(ctx,emptyGraphics,0);expect(c.fillText).not.toHaveBeenCalled();
 drawGraphics(ctx,{...emptyGraphics,subtitle:'Tema',caption:'Nome · Cargo',ticker:'Notícias',sponsor:'Marca',recording:true},0);
 expect(c.fillText.mock.calls.map(x=>x[0])).toEqual(['Tema','Nome · Cargo','Marca','● A GRAVAR','Notícias']);
 expect(c.restore).toHaveBeenCalledTimes(2);
});
