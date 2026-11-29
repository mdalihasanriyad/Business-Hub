import { z } from 'zod';
import { getDb } from '../db';
import { HttpError, type Route } from '../http';
import { imageBucket, MAX_IMAGE_BYTES, MAX_POST_IMAGE_BYTES, saveImage, sniffImage } from '../images';
import { rateLimit } from '../rateLimit';
import { parseId } from '../validators';

const uploadSchema = z.object({ data: z.string().min(16).max(600_000) });

const postUploadSchema = z.object({ data: z.string().min(16).max(2_100_000) });

export const fileRoutes: Route[] = [
  {
    // Social post images: JPEG only (Instagram rejects PNG/WebP/GIF). The client converts and fits them first.
    method: 'POST',
    pattern: 'files/post-image',
    auth: true,
    handler: async ({ body, user, res }) => {
      await rateLimit(`upload:${user!.id}`, 120, 3600);
      const { data } = postUploadSchema.parse(body);
      const buf = Buffer.from(data, 'base64');
      if (buf.length === 0 || buf.length > MAX_POST_IMAGE_BYTES) throw new HttpError(413, 'image_too_large');
      if (sniffImage(buf) !== 'image/jpeg') throw new HttpError(415, 'jpeg_required');
      const imageId = await saveImage(await getDb(), buf, 'image/jpeg', user!.id, 'post');
      res.status(201);
      return { imageId };
    },
  },
  {
    // Client compresses to ≤400 KB WebP/JPEG and sends base64 JSON (Vercel body limit is 4.5 MB).
    method: 'POST',
    pattern: 'files/product-image',
    auth: true,
    handler: async ({ body, user, res }) => {
      await rateLimit(`upload:${user!.id}`, 60, 3600);
      const { data } = uploadSchema.parse(body);
      const buf = Buffer.from(data, 'base64');
      if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) throw new HttpError(413, 'image_too_large');
      const type = sniffImage(buf); // trust the bytes, not the client's claim
      if (!type) throw new HttpError(415, 'invalid_image');
      const imageId = await saveImage(await getDb(), buf, type, user!.id);
      res.status(201);
      return { imageId };
    },
  },
  {
    method: 'GET',
    pattern: 'files/:id',
    auth: true,
    handler: async ({ req, res, params }) => {
      const id = parseId(params.id);
      const bucket = imageBucket(await getDb());
      const file = await bucket.find({ _id: id }).limit(1).next();
      if (!file) throw new HttpError(404, 'not_found');
      const etag = `"${id.toHexString()}"`;
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const c of bucket.openDownloadStream(id)) chunks.push(c as Buffer);
      res.setHeader('Content-Type', (file.metadata as { contentType?: string } | undefined)?.contentType ?? 'application/octet-stream');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.status(200).end(Buffer.concat(chunks));
    },
  },
];
