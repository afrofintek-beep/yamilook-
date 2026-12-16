// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { readPaymentCode, splitBill } from './bill';

it('repartição exacta, incluindo o pagador', () => {
  expect(splitBill(10000000, 5)).toEqual(Array(5).fill(2000000));
  expect(splitBill(10000, 3)).toEqual([3334,3333,3333]);
  for (let count = 2; count <= 50; count++) {
    const parts = splitBill(99999999, count);
    expect(parts.reduce((a,b) => a+b)).toBe(99999999);
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
  }
});
it('recusa valores e quantidades inválidos', () => {
  for (const [total,n] of [[1,2],[100,1],[100,51],[100,2.5],[NaN,2],[100000001,2]])
    expect(() => splitBill(total,n)).toThrow();
});
const id = '12345678-abcd-4321-9999-000000000000';
it('conserva os pedidos internos', () => {
  for (const prefix of ['', '/papos-app'])
    expect(readPaymentCode(location.origin + prefix + '/payment-point/' + id)).toBe(id);
});
it.each(['mcx:123','unitelmoney:123','0002010102','texto','javascript:alert(1)',
  'https://example.invalid/payment-point/' + id, location.origin + '/payment-point/abc',
  location.origin.replace('://', '://user@') + '/payment-point/' + id])
  ('bloqueia %s', code => expect(() => readPaymentCode(code)).toThrow());
