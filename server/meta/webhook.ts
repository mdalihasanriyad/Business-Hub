import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ObjectId } from 'mongodb';
import { safeEqual } from '../auth';
import { C, getDb, type MetaEventDoc } from '../db';
import { env } from '../env';

const RETENTION_MS = 90 * 86_400_000;

/**
 * Meta webhook endpoint, written against plain Node http objects so the same code runs as a Vercel function
 * (api/webhooks/meta.ts, body parsing disabled) and in the local dev server. The HMAC must be computed over the
 * RAW bytes Meta sent, which is why this cannot go through the JSON-parsing catch-all router.
 *
 *  GET  — subscription handshake: echo hub.challenge when hub.verify_token matches META_WEBHOOK_VERIFY_TOKEN.
 *  POST — verify X-Hub-Signature-256 (HMAC-SHA256 with the app secret), store the event, answer 200 quickly.
 *         Processing (messages, comments) is added in later checkpoints from the stored events.
 */
export async function handleMetaWebhook(req: IncomingMessage, res: ServerResponse, raw: Buffer): Promise<void> {
  const e = env();
  const send = (code: number, body = '') => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(body);
  };

  if (req.method === 'GET') {
    const q = new URL(req.url ?? '/', 'http://localhost').searchParams;
    const token = q.get('hub.verify_token') ?? '';
    if (q.get('hub.mode') === 'subscribe' && e.META_WEBHOOK_VERIFY_TOKEN && safeEqual(token, e.META_WEBHOOK_VERIFY_TOKEN)) {
      return send(200, q.get('hub.challenge') ?? '');
    }
    return send(403, 'Forbidden');
  }
  if (req.method !== 'POST') return send(405, 'Method Not Allowed');
  if (!e.META_APP_SECRET) return send(503, 'Not configured');

  const header = String(req.headers['x-hub-signature-256'] ?? '');
  const expected = `sha256=${createHmac('sha256', e.META_APP_SECRET).update(raw).digest('hex')}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return send(401, 'Invalid signature');

  let payload: { object?: string };
  try {
    payload = JSON.parse(raw.toString('utf8')) as { object?: string };
  } catch {
    return send(400, 'Invalid JSON');
  }
  const now = new Date();
  // identical bytes (Meta retries) are stored once
  await (await getDb()).collection<MetaEventDoc>(C.metaEvents).updateOne(
    { dedupeKey: createHash('sha256').update(raw).digest('hex') },
    { $setOnInsert: { _id: new ObjectId(), object: String(payload.object ?? 'unknown'), payload, receivedAt: now, status: 'new', expiresAt: new Date(now.getTime() + RETENTION_MS) } },
    { upsert: true },
  );
  return send(200, 'EVENT_RECEIVED');
}
