import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleMetaWebhook } from '../../server/meta/webhook';

// Body parsing is disabled so the HMAC can be verified over the exact bytes Meta sent.
export const config = { api: { bodyParser: false } };

const MAX_BYTES = 2_000_000;

async function readRaw(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const b = chunk as Buffer;
    size += b.length;
    if (size > MAX_BYTES) throw new Error('payload_too_large');
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    await handleMetaWebhook(req, res, req.method === 'POST' ? await readRaw(req) : Buffer.alloc(0));
  } catch (err) {
    console.error('Meta webhook failed:', err instanceof Error ? err.message : 'unknown');
    if (!res.headersSent) {
      res.statusCode = 500;
      res.end('error');
    }
  }
}
