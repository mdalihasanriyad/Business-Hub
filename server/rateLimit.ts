import { C, getDb, type RateLimitDoc } from './db';
import { HttpError } from './http';

/** Fixed-window counter stored in MongoDB (works across serverless instances). */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  const col = (await getDb()).collection<RateLimitDoc>(C.rateLimits);
  const now = new Date();
  // TTL cleanup runs only every ~60s, so drop an expired window explicitly.
  await col.deleteOne({ _id: key, expiresAt: { $lte: now } });
  const doc = await col.findOneAndUpdate(
    { _id: key },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + windowSeconds * 1000) } },
    { upsert: true, returnDocument: 'after' },
  );
  if (doc && doc.count > limit) throw new HttpError(429, 'rate_limited');
}
