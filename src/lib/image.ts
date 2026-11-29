import { ApiError } from './errors';

const MAX_SIDE = 800;
const MAX_BYTES = 380 * 1024;

const toBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));
const toBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] ?? '');
    fr.onerror = () => reject(new ApiError(0, 'invalid_image', 'read failed'));
    fr.readAsDataURL(b);
  });

/** Downscale to ≤800px and re-encode (WebP, or JPEG where WebP is unsupported) to stay under ~380 KB. */
export async function compressImage(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new ApiError(0, 'invalid_image', 'type');
  if (file.size > 15 * 1024 * 1024) throw new ApiError(0, 'image_too_large', 'size');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new ApiError(0, 'invalid_image', 'decode');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ApiError(0, 'invalid_image', 'canvas');
  ctx.fillStyle = '#fff'; // flatten transparency so JPEG output is not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const type = (await toBlob(canvas, 'image/webp', 0.8))?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  for (const q of [0.85, 0.75, 0.65, 0.5, 0.4]) {
    const blob = await toBlob(canvas, type, q);
    if (blob && blob.size <= MAX_BYTES) return toBase64(blob);
  }
  throw new ApiError(0, 'image_too_large', 'size');
}

export interface PreparedImage {
  /** base64 JPEG (no data: prefix) */
  data: string;
  width: number;
  height: number;
}

const IG_MIN_RATIO = 0.8; // 4:5
const IG_MAX_RATIO = 1.91;
const POST_MAX_EDGE = 1440; // Instagram's maximum width
const POST_MAX_BYTES = 1_400_000;

/**
 * Converts any image to the JPEG Instagram requires. With `fitInstagram` the picture is centre-cropped into
 * Instagram's allowed shape (4:5 … 1.91:1); `ratio` crops to an exact shape instead (carousel items must match).
 */
export async function prepareJpeg(file: Blob, opts: { fitInstagram?: boolean; ratio?: number } = {}): Promise<PreparedImage> {
  if (!file.type.startsWith('image/')) throw new ApiError(0, 'invalid_image', 'type');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new ApiError(0, 'invalid_image', 'decode');
  }
  const natural = bmp.width / bmp.height;
  const target = opts.ratio ?? (opts.fitInstagram ? Math.min(IG_MAX_RATIO, Math.max(IG_MIN_RATIO, natural)) : natural);
  // largest centred rectangle of the target shape inside the source
  let sw = bmp.width;
  let sh = bmp.height;
  if (natural > target) sw = Math.round(bmp.height * target);
  else if (natural < target) sh = Math.round(bmp.width / target);
  const sx = Math.round((bmp.width - sw) / 2);
  const sy = Math.round((bmp.height - sh) / 2);
  const scale = Math.min(1, POST_MAX_EDGE / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ApiError(0, 'invalid_image', 'canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  bmp.close();
  for (const q of [0.9, 0.8, 0.7, 0.6, 0.5]) {
    const blob = await toBlob(canvas, 'image/jpeg', q);
    if (blob && blob.size <= POST_MAX_BYTES) return { data: await toBase64(blob), width: canvas.width, height: canvas.height };
  }
  throw new ApiError(0, 'image_too_large', 'size');
}
