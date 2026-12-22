import { createHash, timingSafeEqual } from 'node:crypto';

// Deliberately independent of login, payments and existing web app routes.
// Both the invite hash and the signed storage URL are server-only configuration.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }
  const invite = req.query?.invite;
  const expected = process.env.ANDROID_TEST_INVITE_SHA256 || '';
  if (typeof invite !== 'string' || !/^[a-f0-9]{64}$/.test(invite) || !/^[a-f0-9]{64}$/.test(expected)) {
    return res.status(404).end();
  }
  const actual = createHash('sha256').update(invite).digest();
  if (!timingSafeEqual(actual, Buffer.from(expected, 'hex'))) {
    return res.status(404).end();
  }
  try {
    const url = new URL(process.env.ANDROID_TEST_DOWNLOAD_URL || '');
    if (url.origin !== 'https://rfayqekonkovfbkwjjum.supabase.co' ||
        url.pathname !== '/storage/v1/object/sign/android-test-downloads/YAMILOOK-Android-Test.apk' ||
        !url.searchParams.get('token')) {
      return res.status(503).end();
    }
    const payload = JSON.parse(Buffer.from(url.searchParams.get('token').split('.')[1], 'base64url').toString('utf8'));
    if (!Number.isFinite(payload.exp) || payload.exp <= Date.now() / 1000) {
      return res.status(410).end();
    }
    url.searchParams.set('download', 'YAMILOOK-Android-Test.apk');
    res.setHeader('Location', url.href);
    return res.status(302).end();
  } catch {
    return res.status(503).end();
  }
}
