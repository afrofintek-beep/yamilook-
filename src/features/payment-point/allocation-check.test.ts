import {expect,it} from 'vitest';
import {allocationCheck} from './allocation-check';
it('shows exact excess without blaming a valid individual amount',()=>{const r=allocationCheck('400000',['a','b','c','d'],{a:'100000',b:'50000',c:'50000',d:'250000'},false)!;expect(r.sum).toBe(45000000);expect(r.difference).toBe(-5000000);expect(r.invalid).toEqual([])});
it('identifies impossible shares and missing fields',()=>{const r=allocationCheck('100',['a','b','c'],{a:'0',b:'101'},false)!;expect(r.invalid).toEqual(['b']);expect(r.missing).toEqual(['c'])});
it('checks percentage precision',()=>{expect(allocationCheck('', ['a','b'],{a:'33,33',b:'66,67'},true)?.difference).toBe(0)});
