import {expect,it,vi} from 'vitest';
import {drawScene,mediaFrames} from './StudioMedia';
import {drawStudioLabel,drawStudioTitle} from './studioGraphics';

it.each([[108,192],[192,108],[720,1280],[1280,720]])('uses YAMILOOK colours for preview and recording at %i × %i',(width,height)=>{
  const colours:string[]=[];
  const c={canvas:{width,height},save:vi.fn(),restore:vi.fn(),drawImage:vi.fn(),
    set fillStyle(colour:string){colours.push(colour)},fillRect:vi.fn(),fillText:vi.fn()};
  const ctx=c as unknown as CanvasRenderingContext2D;
  const element=new Image();
  Object.defineProperties(element,{naturalWidth:{value:1920},naturalHeight:{value:1080}});
  const {media}=mediaFrames(width,height,'split',true);
  drawScene(ctx,'media','',{element,kind:'image',url:''},'','',media);
  expect(colours).toEqual(['#131315']);
  expect(c.fillRect).toHaveBeenCalledWith(0,0,width,height);
  const [,x,y,w,h]=c.drawImage.mock.calls[0];
  expect(w/h).toBeCloseTo(16/9);
  expect(x+w).toBeLessThanOrEqual(media.w+.001);
  expect(y+h).toBeLessThanOrEqual(media.h+.001);
  for(const scene of ['opening','closing'] as const){
    colours.length=0;
    drawScene(ctx,scene,'ATITUDE',null,'Obrigado','Bem-vindos');
    expect(colours).toEqual(['#131315','#f1c344','#fafafa']);
  }
  colours.length=0;
  drawStudioLabel(ctx,media,'Ana');
  drawStudioTitle(ctx,'ATITUDE');
  const band=['rgba(19,19,21,.94)','#f1c344','#fafafa'];
  expect(colours).toEqual([...band,...band]);
});
