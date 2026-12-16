import { describe, expect, it } from 'vitest';
import { calculate } from './juntos';

describe('MASSA JUNTOS in cents', () => {
  const ids = ['a', 'b', 'c'];
  it('keeps every cent', () => expect(calculate(100, ids, 'equal', {}, [])).toEqual([34, 33, 33]));
  it('allows the organiser to cover zero', () =>
    expect(calculate(300, ids, 'custom', { a: '0', b: '1', c: '2' }, [])).toEqual([0, 100, 200]));
  it('allocates the largest fractional remainders first', () =>
    expect(calculate(101, ids, 'percent', { a: '25', b: '25', c: '50' }, [])).toEqual([25, 25, 51]));
  it('rejects invalid totals and percentages', () => {
    expect(() => calculate(300, ids, 'percent', { a: '40', b: '40', c: '40' }, [])).toThrow();
    expect(() => calculate(300, ids, 'custom', { a: '1', b: '1', c: '2' }, [])).toThrow();
  });
  it('splits a shared item and includes personal purchases', () => {
    expect(
      calculate(301, ids, 'items', {}, [
        { label: 'Água', value: '1,01', ids: ['a', 'b'] },
        { label: 'Pão', value: '2', ids: ['c'] },
      ]),
    ).toEqual([51, 50, 200]);
  });
  it('rejects duplicate people and removed participants', () => {
    expect(() => calculate(100, ['a', 'a'], 'equal', {}, [])).toThrow();
    expect(() =>
      calculate(100, ids, 'items', {}, [{ label: 'Pão', value: '1', ids: ['a', 'b', 'd'] }]),
    ).toThrow();
  });
});
