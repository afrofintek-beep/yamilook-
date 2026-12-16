import {it,expect} from 'vitest';
import {calculate,itemAmount} from './juntos';
it('multiplies quantities before allocating every cent',()=>{const item={label:'Água',value:'2500',quantity:'3',ids:['a','b']};expect(itemAmount(item)).toBe(750000);expect(calculate(750000,['a','b'],'items',{},[item])).toEqual([375000,375000]);});
it('rejects fractional, missing and oversized quantities',()=>{for(const quantity of ['0','1,5','','1000'])expect(()=>itemAmount({label:'Água',value:'1',quantity,ids:['a']})).toThrow();});
it('preserves old drafts with implicit quantity one',()=>expect(itemAmount({label:'Frango',value:'15000',ids:['a']})).toBe(1500000));
