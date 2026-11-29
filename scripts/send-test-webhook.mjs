// Exercises the Meta webhook endpoint WITHOUT Meta or a public tunnel: handshake, bad token, signed event, bad signature.
// Usage (dev server running):  npm run test:webhook   [base-url, default http://localhost:5173]
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

try {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch {
  /* no .env file: rely on the environment */
}

const base = (process.argv[2] ?? 'http://localhost:5173').replace(/\/$/, '');
const url = `${base}/api/webhooks/meta`;
const secret = process.env.META_APP_SECRET;
const verify = process.env.META_WEBHOOK_VERIFY_TOKEN;
if (!secret || !verify) {
  console.error('Set META_APP_SECRET and META_WEBHOOK_VERIFY_TOKEN in .env first.');
  process.exit(1);
}

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};

let r = await fetch(`${url}?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verify)}&hub.challenge=424242`);
check('handshake with the right verify token echoes the challenge', r.status === 200 && (await r.text()) === '424242', `HTTP ${r.status}`);

r = await fetch(`${url}?hub.mode=subscribe&hub.verify_token=wrong-token&hub.challenge=1`);
check('handshake with a wrong verify token is refused', r.status === 403, `HTTP ${r.status}`);

const body = JSON.stringify({ object: 'page', entry: [{ id: 'TEST', time: Date.now(), messaging: [{ message: { text: 'test event ✓ ünïcödé' } }] }] });
const sign = (b) => `sha256=${createHmac('sha256', secret).update(b).digest('hex')}`;

r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sign(body) }, body });
check('correctly signed event is accepted (non-ASCII text proves raw-byte signing)', r.status === 200, `HTTP ${r.status}`);

r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sign(body + ' ') }, body });
check('event with a bad signature is rejected', r.status === 401, `HTTP ${r.status}`);

r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
check('event without a signature is rejected', r.status === 401, `HTTP ${r.status}`);

console.log(failed ? `\n${failed} check(s) failed` : '\nAll webhook checks passed. The event counter in Settings → Integrations should have gone up by one.');
process.exit(failed ? 1 : 0);
