import { expect, it } from 'vitest';
import { arrange, frames, type Settings } from './composition';

it('fills portrait and landscape without overlaps or unused cells', () => {
  for (const [w,h] of [[720,1280],[1280,720]]) for (const focus of [true,false]) {
    for (let n=1;n<=16;n++) {
      const boxes = frames(n,w,h,focus);
      expect(boxes).toHaveLength(n);
      expect(boxes.reduce((sum,b) => sum+b.w*b.h,0)).toBeCloseTo(w*h);
      boxes.forEach((b,i) => {
        expect(b.x>=0 && b.y>=0 && b.x+b.w<=w+0.001 && b.y+b.h<=h+0.001).toBe(true);
        for (const a of boxes.slice(0,i))
          expect(a.x+a.w<=b.x+0.001 || a.y+a.h<=b.y+0.001 || b.x+b.w<=a.x+0.001 || b.y+b.h<=a.y+0.001).toBe(true);
      });
    }
  }
});
it('gives three cameras a full width lead above two equal tiles', () => {
  expect(frames(3,720,1280,false)).toEqual([
    {x:0,y:0,w:720,h:768},{x:0,y:768,w:360,h:512},{x:360,y:768,w:360,h:512}
  ]);
});
const items = ['a','b','c'].map(person => ({person,key:person,screen:false,label:person}));
const settings: Settings = {portrait:true,shot:'director',focus:'c',solo:true};
it('keeps solo private when the chosen camera disappears', () => {
  expect(arrange(items,settings,'a')).toEqual([items[2]]);
  expect(arrange(items.slice(0,2),settings,'a')).toEqual([]);
});
it('prioritises the speaker or shared screen unless the director overrides it', () => {
  const speaker = {...settings,shot:'speaker' as const,solo:false};
  expect(arrange(items,speaker,'b')[0].person).toBe('b');
  const shared = [...items,{...items[0],screen:true,key:'display'}];
  expect(arrange(shared,speaker,'b')[0].screen).toBe(true);
  expect(arrange(shared,{...settings,solo:false},'b')[0].person).toBe('c');
});
