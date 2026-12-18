import { expect, it, vi } from 'vitest';
import { parseOrderLink } from './api';
import { queueReceipt, takeReceipt } from './chatQr';

it('reads a KOSOLOLA screenshot on YAMILOOK and vice versa, ignoring unrelated QR codes', () => {
  const id = '12345678-1234-1234-1234-123456789abc';
  for (const [from, to] of [['kosolola.com','www.yamilook.com'],['www.yamilook.com','kosolola.com']]) {
    vi.stubGlobal('window', {location: {origin: 'https://' + to}});
    try {
      expect(parseOrderLink('https://' + from + '/papos-app/payment-point/' + id)).toBe(id);
      expect(() => parseOrderLink('https://' + from + '.example.org/payment-point/' + id)).toThrow();
      expect(() => parseOrderLink('https://' + from + '/profile/' + id)).toThrow();
    } finally { vi.unstubAllGlobals(); }
  }
});

it('delivers once and only to the private seller chat for the same buyer', () => {
  const source = {chat: 'c', message: 'm', sender: 'seller', order: 'o'};
  queueReceipt(source, 'buyer');
  expect(takeReceipt('c','buyer',['seller','other'])).toBeUndefined();
  expect(takeReceipt('c','buyer',['other'])).toBeUndefined();
  expect(takeReceipt('c','other',['seller'])).toBeUndefined();
  expect(takeReceipt('other','buyer',['seller'])).toBeUndefined();
  expect(takeReceipt('c','buyer',['seller'])).toMatchObject(source);
  expect(takeReceipt('c','buyer',['seller'])).toBeUndefined();
});
