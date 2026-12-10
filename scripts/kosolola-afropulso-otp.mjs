// Server-side acceptance run for the isolated KOSOLOLA test client.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = new URL(process.env.AFROPULSO_TEST_ORIGIN);
if (!['localhost', '127.0.0.1'].includes(base.hostname) || base.protocol !== 'http:') {
  throw new Error('Use an isolated AFROPULSO simulator on loopback.');
}
const token = process.env.AFROPULSO_TEST_CLIENT_KEY;
if (!token) throw new Error('Missing AFROPULSO_TEST_CLIENT_KEY');
const context = { purpose: 'kosolola-otp-acceptance', session: randomUUID() };
async function post(path, body) {
  const response = await fetch(new URL('/api/operations/' + path, base), {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}
const request = { ...context, to: '+12025550123', operator_id: 'simulator' };
const issued = await post('otp', request);
assert.equal(issued.status, 202);
assert.equal(issued.data.simulated, true);
assert.equal(issued.data.message.client, 'kosolola-test');
const duplicate = await post('otp', request);
assert.equal(duplicate.status, 429);
assert.equal(duplicate.data.error_code, 'OTP_COOLDOWN');
const verification = { ...context, id: issued.data.id, code: issued.data.code };
const verified = await post('otp/verify', verification);
assert.equal(verified.status, 200);
assert.equal(verified.data.verified, true);
const reused = await post('otp/verify', verification);
assert.equal(reused.status, 422);
assert.equal(reused.data.error_code, 'OTP_INVALID');
console.log('KOSOLOLA → AFROPULSO: issued 202, duplicate 429, verified 200, reuse 422.');
