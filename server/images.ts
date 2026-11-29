import { GridFSBucket, ObjectId, type Db } from 'mongodb';

export const MAX_IMAGE_BYTES = 400 * 1024;
export const imageBucket = (db: Db): GridFSBucket => new GridFSBucket(db, { bucketName: 'product_images' });

export function sniffImage(b: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

export function saveImage(db: Db, buf: Buffer, contentType: string, uploadedBy: string, purpose = 'product'): Promise<string> {
  return new Promise((resolve, reject) => {
    const up = imageBucket(db).openUploadStream('product-image', { metadata: { contentType, uploadedBy, purpose } });
    up.once('error', reject);
    up.once('finish', () => resolve(up.id.toHexString()));
    up.end(buf);
  });
}

export async function imageExists(db: Db, id: string): Promise<boolean> {
  return (await imageBucket(db).find({ _id: new ObjectId(id) }).limit(1).hasNext());
}

/** Best-effort: a leftover file is harmless, a failed delete must never fail the request. */
export async function deleteImage(db: Db, id: string): Promise<void> {
  await imageBucket(db).delete(new ObjectId(id)).catch(() => undefined);
}

export const MAX_POST_IMAGE_BYTES = 1_500_000;

/** True when the GridFS file exists and is a JPEG (Instagram accepts nothing else). */
export async function isJpegImage(db: Db, id: string): Promise<boolean> {
  const f = await imageBucket(db).find({ _id: new ObjectId(id) }).limit(1).next();
  return (f?.metadata as { contentType?: string } | undefined)?.contentType === 'image/jpeg';
}
