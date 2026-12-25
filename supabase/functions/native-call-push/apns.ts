import { SignJWT, importPKCS8 } from 'npm:jose@5.9.6';
export const deviceToken = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64,200}$/.test(v);
export type AppTopic = 'com.yamilook.app' | 'com.kosolola.app';
export const appTopic = (v: unknown): v is AppTopic => v === 'com.yamilook.app' || v === 'com.kosolola.app';
export function callPayload(callId: string, expiresAt: number, topic: AppTopic = 'com.yamilook.app') {
  return { aps: { alert: { title: topic === 'com.kosolola.app' ? 'KOSOLOLA' : 'YAMILOOK', body: 'Chamada recebida. Abre a aplicação para atender.' }, sound: 'default' },
    type: 'incoming-call', callId, expiresAt };
}
export function apnsConfig(topic: AppTopic = 'com.yamilook.app') {
  const prefix = topic === 'com.kosolola.app' ? 'KOSOLOLA_APNS_' : 'APNS_';
  const key = Deno.env.get(prefix + 'PRIVATE_KEY'), keyId = Deno.env.get(prefix + 'KEY_ID'), team = Deno.env.get(prefix + 'TEAM_ID');
  return key && keyId && team ? { key, keyId, team } : null;
}
export async function sendCallAlert(token: string, callId: string, expiresAt: number, topic: AppTopic = 'com.yamilook.app') {
  if (!appTopic(topic)) return { sent: false, expired: false };
  const config = apnsConfig(topic);
  if (!config || !deviceToken(token) || expiresAt <= Date.now()) return { sent: false, expired: false };
  const key = await importPKCS8(config.key.replace(/\\n/g, '\n'), 'ES256');
  const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: config.keyId })
    .setIssuer(config.team).setIssuedAt().sign(key);
  // TestFlight uses production APNs. Never accept endpoints or topics from clients.
  const response = await fetch(`https://api.push.apple.com/3/device/${token}`, {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { authorization: `bearer ${jwt}`, 'content-type': 'application/json',
      'apns-topic': topic, 'apns-push-type': 'alert', 'apns-priority': '10',
      'apns-expiration': String(Math.floor(Math.min(expiresAt, Date.now() + 30000) / 1000)),
      'apns-collapse-id': callId },
    body: JSON.stringify(callPayload(callId, expiresAt, topic)),
  });
  const result = response.ok ? null : await response.json().catch(() => null);
  return { sent: response.ok, expired: response.status === 410 || result?.reason === 'BadDeviceToken' };
}

export function messagePayload(messageId: string, conversationId: string) {
  return { aps: { alert: { title: 'KOSOLOLA', body: 'Nova mensagem. Abre a aplicação para ler.' }, sound: 'default', 'thread-id': conversationId },
    type: 'new-message', messageId, conversationId };
}
export function voipPayload(callId: string, expiresAt: number, video: boolean) {
  return { aps: {}, type: 'incoming-call', callId, expiresAt, video };
}
let providerToken: { keyId: string; team: string; key: string; issued: number; jwt: Promise<string> } | undefined;
function senderJwt(config: NonNullable<ReturnType<typeof apnsConfig>>) {
  if (!providerToken || providerToken.keyId !== config.keyId || providerToken.team !== config.team || providerToken.key !== config.key || Date.now()-providerToken.issued>40*60000) {
    const jwt = importPKCS8(config.key.replace(/\\n/g, '\n'),'ES256').then(key=>new SignJWT({}).setProtectedHeader({alg:'ES256',kid:config.keyId}).setIssuer(config.team).setIssuedAt().sign(key));
    providerToken={...config,issued:Date.now(),jwt};
    void jwt.catch(()=>{if(providerToken?.jwt===jwt)providerToken=undefined;});
  }
  return providerToken.jwt;
}
async function sendNativePush(token: string, payload: object, pushType: 'alert' | 'voip', collapse: string, expiration: number, topic: AppTopic = 'com.kosolola.app') {
  const config = apnsConfig(topic);
  if (!config || !deviceToken(token)) return { sent: false, expired: false };
  const jwt = await senderJwt(config);
  const response = await fetch(`https://api.push.apple.com/3/device/${token}`, {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { authorization: `bearer ${jwt}`, 'content-type': 'application/json',
      'apns-topic': pushType === 'voip' ? topic + '.voip' : topic,
      'apns-push-type': pushType, 'apns-priority': '10', 'apns-expiration': String(expiration), 'apns-collapse-id': collapse },
    body: JSON.stringify(payload),
  });
  const result = response.ok ? null : await response.json().catch(() => null);
  return { sent: response.ok, expired: response.status === 410 || result?.reason === 'BadDeviceToken' };
}
export function sendMessageAlert(token: string, messageId: string, conversationId: string) {
  return sendNativePush(token, messagePayload(messageId, conversationId), 'alert', messageId, Math.floor((Date.now()+120000)/1000));
}
export function sendVoipAlert(token: string, callId: string, expiresAt: number, video: boolean, topic: AppTopic = 'com.kosolola.app', ringTicket?: string) {
  if (expiresAt <= Date.now()) return Promise.resolve({ sent: false, expired: false });
  // Never store-and-forward a ringing invitation. Only real calls use PushKit.
  const payload = voipPayload(callId, expiresAt, video);
  const invite = topic === 'com.kosolola.app' && ringTicket ? { ...payload, ringTicket } : payload;
  return sendNativePush(token, invite, 'voip', callId, 0, topic);
}
