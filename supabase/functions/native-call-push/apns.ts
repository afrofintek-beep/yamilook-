import { SignJWT, importPKCS8 } from 'npm:jose@5.9.6';
export const deviceToken = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64,200}$/.test(v);
export function callPayload(callId: string, expiresAt: number) {
  return { aps: { alert: { title: 'YAMILOOK', body: 'Chamada recebida. Abre a aplicação para atender.' }, sound: 'default' },
    type: 'incoming-call', callId, expiresAt };
}
export function apnsConfig() {
  const key = Deno.env.get('APNS_PRIVATE_KEY'), keyId = Deno.env.get('APNS_KEY_ID'), team = Deno.env.get('APNS_TEAM_ID');
  return key && keyId && team ? { key, keyId, team } : null;
}
export async function sendCallAlert(token: string, callId: string, expiresAt: number) {
  const config = apnsConfig();
  if (!config || !deviceToken(token) || expiresAt <= Date.now()) return { sent: false, expired: false };
  const key = await importPKCS8(config.key.replace(/\\n/g, '\n'), 'ES256');
  const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: config.keyId })
    .setIssuer(config.team).setIssuedAt().sign(key);
  // TestFlight uses production APNs. Never accept endpoints or topics from clients.
  const response = await fetch(`https://api.push.apple.com/3/device/${token}`, {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { authorization: `bearer ${jwt}`, 'content-type': 'application/json',
      'apns-topic': 'com.yamilook.app', 'apns-push-type': 'alert', 'apns-priority': '10',
      'apns-expiration': String(Math.floor(Math.min(expiresAt, Date.now() + 30000) / 1000)),
      'apns-collapse-id': callId },
    body: JSON.stringify(callPayload(callId, expiresAt)),
  });
  const result = response.ok ? null : await response.json().catch(() => null);
  return { sent: response.ok, expired: response.status === 410 || result?.reason === 'BadDeviceToken' };
}
