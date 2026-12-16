import { it, expect } from 'vitest';
import { formatAmount, editAmount, amountWords } from './amount-format';
it('formats without changing the raw monetary value',()=>{expect(formatAmount('100000')).toBe('100.000,00');expect(editAmount('100.000,50',10)?.value).toBe('100000,50');expect(formatAmount('0,05')).toBe('0,05');});
it('keeps caret relative to digits and rejects precision loss',()=>{expect(editAmount('1234',2)).toEqual({value:'1234',caret:3});expect(editAmount('1,234',5)).toBeNull();expect(editAmount('',0)).toEqual({value:'',caret:0});});
it('spells amounts and cents',()=>{expect(amountWords('100000')).toBe('cem mil kwanzas');expect(amountWords('1,01')).toBe('um kwanza e um cêntimo');expect(amountWords('1000000')).toBe('um milhão de kwanzas');});

it('pads display only and preserves editable cents',()=>{expect(formatAmount('12,5')).toBe('12,50');expect(formatAmount('0')).toBe('0,00');expect(formatAmount('')).toBe('');expect(formatAmount('12,',false)).toBe('12,');expect(formatAmount('10000',false)).toBe('10.000');});
