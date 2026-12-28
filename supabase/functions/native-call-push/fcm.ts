import { JWT } from 'npm:google-auth-library@9.15.1';

const project = 'kosolola-android-production';
const endpoint = 'https://fcm.googleapis.com/v1/projects/' + project + '/messages:send';
const production = 'https://rfayqekonkovfbkwjjum.supabase.co';
const pkg = 'com.kosolola.app';
let auth: JWT | undefined;

export function fcmConfigured(): boolean {
  if (Deno.env.get('SUPABASE_URL') !== production) return false;
  if (auth) return true;
  try {
    const json = JSON.parse(Deno.env.get('KOSOLOLA_FCM_SERVICE_ACCOUNT') ?? '{}');
    if (json.type !== 'service_account' || json.project_id !== project ||
        !json.client_email?.endsWith('@' + project + '.iam.gserviceaccount.com') ||
        !json.private_key?.includes('BEGIN PRIVATE KEY')) return false;
    auth = new JWT({ email: json.client_email, key: json.private_key,
      scopes: ['https://www.googleapis.com/auth/firebase.messaging'] });
    return true;
  } catch { return false; }
}

export function fcmToken(value: unknown): value is string {
  return typeof value === 'string' && /^fcm:[A-Za-z0-9_:.%-]{32,2048}$/.test(value);
}

type Event = { type: 'incoming-call'; callId: string; expiresAt: number; deviceId: string }
  | { type: 'new-message'; messageId: string; conversationId: string; deviceId: string }
  | { type: 'registration-check' };

export function buildEnvelope(token: string, event: Event, now = Date.now()) {
  if (!fcmToken(token)) return null;
  const android = { restricted_package_name: pkg, priority: 'HIGH', ttl: '120s' };
  let data: Record<string,string>;
  switch (event.type) {
    case 'incoming-call': {
      const seconds = Math.floor((event.expiresAt - now) / 1000);
      if (!Number.isFinite(seconds) || seconds < 1 || seconds > 95) return null;
      android.ttl = Math.min(30, seconds) + 's';
      data = { type: event.type, deviceId: event.deviceId, callId: event.callId, expiresAt: String(event.expiresAt) };
      break;
    }
    case 'new-message':
      data = { type: event.type, deviceId: event.deviceId, messageId: event.messageId, conversationId: event.conversationId };
      break;
    case 'registration-check':
      data = { type: event.type };
      break;
  }
  // Data-only delivery lets the native receiver discard stale events before display.
  return { validate_only: event.type === 'registration-check', message: { token: token.slice(4), android, data } };
}

export async function sendFcm(token: string, event: Event) {
  const failed = { sent: false, expired: false, validated: false };
  if (!fcmToken(token) || !fcmConfigured() || !auth) return failed;
  const { token: access } = await auth.getAccessToken();
  const envelope = buildEnvelope(token, event);
  if (!access || !envelope) return failed;
  const response = await fetch(endpoint, {
    method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
    body: JSON.stringify(envelope),
  });
  if (response.ok) {
    await response.body?.cancel();
    return { sent: !envelope.validate_only, expired: false, validated: envelope.validate_only };
  }
  const body = await response.json().catch(() => null);
  // Neither an OAuth failure nor a project mismatch invalidates a device.
  const expired = response.status === 404 && Array.isArray(body?.error?.details) &&
    body.error.details.some((d: Record<string,string>) =>
      d['@type'] === 'type.googleapis.com/google.firebase.fcm.v1.FcmError' && d.errorCode === 'UNREGISTERED');
  return { ...failed, expired };
}
