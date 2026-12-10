// Opt-in Vite development page for the simulator. Never part of a published build.
const page = '/papos-app/ensaio-otp';
const number = '+12025550123';
const purpose = 'kosolola-otp-acceptance';

export function kosololaOtpRehearsal() {
  const target = process.env.AFROPULSO_TEST_ORIGIN;
  const token = process.env.AFROPULSO_TEST_CLIENT_KEY;
  if (!target || !token) return;
  const origin = new URL(target);
  if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1') {
    throw new Error('AFROPULSO_TEST_ORIGIN must point to the isolated loopback simulator.');
  }
  return {
    name: 'kosolola-otp-rehearsal', apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (![page, page + '/issue', page + '/verify'].includes(req.url)) return next();
        const host = req.headers.host ?? '';
        if (!/^127\.0\.0\.1(:\d+)?$/.test(host) || !['127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
          res.writeHead(403).end(); return;
        }
        res.setHeader('Cache-Control', 'no-store');
        if (req.url === page && req.method === 'GET') {
          const { readFile } = await import('node:fs/promises');
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(await readFile(new URL('./kosolola-otp-rehearsal.html', import.meta.url))); return;
        }
        if (req.method !== 'POST' || req.headers.origin !== 'http://' + host ||
            req.headers['content-type'] !== 'application/json') {
          res.writeHead(403).end(); return;
        }
        try {
          let raw = '';
          for await (const chunk of req) {
            raw += chunk;
            if (raw.length > 1024) { res.writeHead(413).end(); return; }
          }
          const { session, id, code } = JSON.parse(raw);
          if (typeof session !== 'string' || !/^[a-f0-9-]{36}$/.test(session)) {
            res.writeHead(400).end(); return;
          }
          const issue = req.url === page + '/issue';
          const response = await fetch(new URL('/api/operations/' + (issue ? 'otp' : 'otp/verify'), origin), {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
            headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
            body: JSON.stringify(issue ? { session, purpose, to: number, operator_id: 'simulator' }
              : { session, purpose, id, code }),
          });
          res.writeHead(response.status, { 'Content-Type': 'application/json' }).end(await response.text());
        } catch {
          res.writeHead(502).end('{"error_code":"SIMULATOR_UNAVAILABLE"}');
        }
      });
    },
  };
}
