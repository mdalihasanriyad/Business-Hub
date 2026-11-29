import { z } from 'zod';

const schema = z.object({
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_DB: z.string().min(1).default('baby_food_gallery'),
  SETUP_TOKEN: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(24).optional()),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  // Meta (Facebook / Instagram) — all optional; the app runs without them and Settings → Integrations explains what is missing.
  META_APP_ID: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(5).optional()),
  META_APP_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(10).optional()),
  META_CONFIG_ID: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(5).optional()),
  META_GRAPH_VERSION: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^v\d+\.\d+$/).default('v25.0')),
  META_REDIRECT_URI: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  META_WEBHOOK_VERIFY_TOKEN: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(12).optional()),
  TOKEN_ENCRYPTION_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(32).optional()),
  // Social publishing: Meta fetches images from a PUBLIC https address; the scheduler endpoint is protected by a shared secret.
  PUBLIC_BASE_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  CRON_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(16).optional()),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Invalid server environment: ${detail}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export function useSecureCookies(): boolean {
  return ['production', 'preview'].includes(process.env.VERCEL_ENV ?? '') || process.env.NODE_ENV === 'production';
}
