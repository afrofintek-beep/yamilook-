import { describe, expect, it, vi } from 'vitest';
import { editorialText, drawStudioLabel, drawStudioTitle } from './studioGraphics';

function context() {
  return { canvas:{width:1280,height:720}, save:vi.fn(), restore:vi.fn(),
    fillRect:vi.fn(), fillText:vi.fn() };
}
describe('Studio graphics', () => {
  it('normalizes control characters and bounds Unicode text', () => {
    expect(editorialText('  Ana\n  Silva  ')).toBe('Ana Silva');
    expect(editorialText('😀😀😀',2)).toBe('😀😀');
    expect(editorialText('A\u202eB')).toBe('A B');
  });
  it('does not draw missing names or tiny tiles', () => {
    const c=context();
    drawStudioLabel(c as unknown as CanvasRenderingContext2D,{x:0,y:0,w:40,h:30},'Ana');
    drawStudioLabel(c as unknown as CanvasRenderingContext2D,{x:0,y:0,w:400,h:300},'');
    expect(c.fillText).not.toHaveBeenCalled();
  });
  it('draws labels inside their tile and restores context', () => {
    const c=context();
    drawStudioLabel(c as unknown as CanvasRenderingContext2D,{x:100,y:100,w:400,h:300},'Ana');
    for(const [x,y,w,h] of c.fillRect.mock.calls) {
      expect(x).toBeGreaterThanOrEqual(100);expect(y).toBeGreaterThanOrEqual(100);
      expect(x+w).toBeLessThanOrEqual(500);expect(y+h).toBeLessThanOrEqual(400);
    }
    expect(c.fillText.mock.calls[0][0]).toBe('Ana');
    expect(c.restore).toHaveBeenCalledOnce();
  });
  it('draws title only when provided', () => {
    const c=context(), ctx=c as unknown as CanvasRenderingContext2D;
    drawStudioTitle(ctx,'');expect(c.fillText).not.toHaveBeenCalled();
    drawStudioTitle(ctx,'Conversas de Liderança');
    expect(c.fillText.mock.calls.map(call=>call[0])).toEqual(['ONJANGO STUDIO','Conversas de Liderança']);
  });
});
