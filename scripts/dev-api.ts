/**
 * Local API server for development — no Vercel CLI, account or deployment needed.
 * It runs the very same router that Vercel's catch-all function (api/[...path].ts) uses,
 * and Vite proxies /api to it (see vite.config.ts).
 */
import 'dotenv/config';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from '../server/db';
import { handleMetaWebhook } from '../server/meta/webhook';
import { dispatch } from '../server/router';
import { runDuePosts } from '../server/social/publisher';

const PORT = Number(process.env.API_PORT ?? 3001);
const MAX_BODY = 5 * 1024 * 1024;

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('body_too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

type CompatRes = ServerResponse & { status: (code: number) => CompatRes; json: (body: unknown) => void };

function sendJson(res: ServerResponse, code: number, body: unknown): void {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  try {
    const raw = await readBody(req);
    // The Meta webhook needs the raw bytes for signature verification (on Vercel it is its own function).
    if ((req.url ?? '').split('?')[0] === '/api/webhooks/meta') {
      await handleMetaWebhook(req, res, raw);
      return;
    }
    let body: unknown;
    if (raw.length > 0 && (req.headers['content-type'] ?? '').includes('application/json')) {
      try {
        body = JSON.parse(raw.toString('utf8'));
      } catch {
        return sendJson(res, 400, { error: { code: 'validation_failed', message: 'Invalid JSON body' } });
      }
    }
    (req as unknown as { body?: unknown }).body = body;

    const r = res as CompatRes;
    r.status = (code) => {
      res.statusCode = code;
      return r;
    };
    r.json = (payload) => {
      if (!res.hasHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(payload));
    };
    if (!(req.url ?? '').startsWith('/api/files/')) res.setHeader('Cache-Control', 'no-store');

    await dispatch(req as unknown as VercelRequest, res as unknown as VercelResponse);
  } catch (e) {
    console.error('[dev-api] request failed', e);
    if (!res.headersSent) sendJson(res, 500, { error: { code: 'internal_error', message: 'Internal server error' } });
  }
});

if (!process.env.MONGODB_URI) {
  console.error('\n[dev-api] MONGODB_URI is not set. Copy .env.example to .env and fill it in.\n');
}
server.listen(PORT, '127.0.0.1', () => {
  console.log(`[dev-api] listening on http://127.0.0.1:${PORT}  (Vite proxies /api here)`);
});

// Local stand-in for the production scheduler (cron): publish scheduled social posts that have become due.
if (process.env.MONGODB_URI) {
  setInterval(() => {
    void getDb()
      .then((db) => runDuePosts(db, 40_000))
      .then((r) => {
        if (r.processed > 0) console.log(`[scheduler] published ${r.published}, failed ${r.failed} of ${r.processed} due post(s)`);
      })
      .catch((e: unknown) => console.error('[scheduler] failed:', e instanceof Error ? e.message : e));
  }, 60_000);
}
