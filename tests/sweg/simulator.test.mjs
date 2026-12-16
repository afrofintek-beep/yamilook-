import test from 'node:test';
import assert from 'node:assert/strict';
import { createSwegSimulator } from '../../supabase/functions/_shared/sweg-simulator.ts';

const sale = { channel: 'YAMILOOK', payment: 'SIM-001', confirmed: true,
  items: [{ sku: 'TEST', quantity: 2, cents: 261625 }] };
const setup = () => createSwegSimulator()('SIM-A');

test('pending is not issuance and snapshots cannot mutate records', () => {
  const a = setup();
  const ft = a.invoice(sale);
  assert.equal(ft.successful, false);
  assert.equal(ft.status, 'Pending');
  ft.payload.lines[0].quantity = 10;
  const line = a.status(ft.payload.documentNo).payload.lines[0];
  assert.equal(line.quantity, 2);
  assert.equal(line.unitPrice, 2616.25);
});
test('shared payment across apps produces one invoice', () => {
  const a = setup();
  assert.deepEqual(a.invoice(sale), a.invoice({...sale, channel:'KOSOLOLA'}));
  assert.throws(() => a.invoice({...sale, items:[{...sale.items[0], cents:1}]}), /conflict/);
  assert.match(a.invoice({...sale,payment:'SIM-002'}).payload.documentNo, /\/2$/);
});
test('merchant isolation', () => {
  const merchant = createSwegSimulator();
  const no = merchant('SIM-A').invoice(sale).payload.documentNo;
  assert.throws(() => merchant('SIM-B').status(no), /unknown/);
  assert.notEqual(merchant('SIM-B').invoice(sale).payload.documentNo, no);
  assert.throws(() => merchant('LIVE'), /unknown/);
});
test('full credit must match issued invoice and is idempotent', () => {
  const a = setup();
  const no = a.invoice(sale).payload.documentNo;
  assert.throws(() => a.credit(sale,no), /invalid_reference/);
  assert.equal(a.resolve(no,'Issued').successful,true);
  assert.throws(() => a.credit({...sale,payment:'SIM-002'},no), /invalid_reference/);
  const nc = a.credit(sale,no);
  assert.equal(nc.payload.documentType,'NC');
  assert.equal(nc.payload.lines[0].referenceInfo.reference,no);
  assert.deepEqual(a.credit(sale,no),nc);
  a.resolve(nc.payload.documentNo,'Issued');
  assert.throws(() => a.credit(sale,nc.payload.documentNo), /invalid_reference/);
});
test('rejection is final', () => {
  const a = setup();
  const no = a.invoice(sale).payload.documentNo;
  a.resolve(no,'Rejected');
  assert.throws(() => a.resolve(no,'Issued'), /invalid_transition/);
  assert.throws(() => a.credit(sale,no), /invalid_reference/);
});
test('invalid sales do not consume numbers', () => {
  const a = setup();
  for (const change of [{confirmed:false},{payment:'LIVE'}, {items:[]},
    {items:[{...sale.items[0],cents:0.1}]},{items:[{...sale.items[0],quantity:-1}]}])
    assert.throws(() => a.invoice({...sale,...change}), /invalid/);
  assert.throws(() => a.credit(sale), /missing/);
  assert.match(a.invoice(sale).payload.documentNo, /\/1$/);
});

