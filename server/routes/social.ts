import { ObjectId, type Filter } from 'mongodb';
import { z } from 'zod';
import { safeEqual } from '../auth';
import { C, getDb, type MetaAssetDoc, type SocialPostDoc, type SocialTarget } from '../db';
import { env } from '../env';
import { HttpError, type Ctx, type Route } from '../http';
import { imageBucket, isJpegImage } from '../images';
import { verifyMedia } from '../social/media';
import { publishNow, runDuePosts } from '../social/publisher';
import { escapeRegex, objectId, pageParams, parseId, parseQuery } from '../validators';

const IG_CAPTION_MAX = 2200;
const IG_HASHTAGS_MAX = 30;

const postSchema = z.object({
  text: z.string().trim().max(5000).default(''),
  instagramText: z.string().trim().max(IG_CAPTION_MAX).optional(),
  link: z.union([z.literal(''), z.string().trim().url().max(500)]).optional(),
  mediaIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(10).default([]),
  targetIds: z.array(objectId).min(1).max(20),
  scheduleAt: z.string().datetime().optional(),
});
type PostInput = z.infer<typeof postSchema>;

const dto = (p: SocialPostDoc) => ({
  id: p._id.toHexString(),
  status: p.status,
  text: p.text,
  instagramText: p.instagramText ?? null,
  link: p.link ?? null,
  mediaIds: p.mediaIds,
  scheduledAt: p.scheduledAt ? p.scheduledAt.toISOString() : null,
  targets: p.targets.map((t) => ({
    assetId: t.assetId.toHexString(),
    kind: t.kind,
    name: t.name,
    username: t.username ?? null,
    status: t.status,
    permalink: t.permalink ?? null,
    error: t.error ?? null,
    attempts: t.attempts,
    publishedAt: t.publishedAt ? t.publishedAt.toISOString() : null,
  })),
  createdByName: p.createdByName,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
  publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
});

/** Checks the content against each chosen network's rules and returns the targets to store. */
async function buildTargets(input: PostInput): Promise<SocialTarget[]> {
  const db = await getDb();
  const assets = await db.collection<MetaAssetDoc>(C.metaAssets).find({ _id: { $in: input.targetIds } }).toArray();
  if (assets.length !== new Set(input.targetIds.map((i) => i.toHexString())).size) throw new HttpError(404, 'meta_asset_not_found');
  for (const a of assets) if (a.status !== 'active') throw new HttpError(409, 'social_target_inactive', undefined, { name: a.name });

  const hasIg = assets.some((a) => a.kind === 'instagram');
  const hasFb = assets.some((a) => a.kind === 'page');
  const caption = input.instagramText ?? input.text;
  if (input.mediaIds.length === 0 && !input.text) throw new HttpError(422, 'social_empty');
  if (hasIg) {
    if (input.mediaIds.length === 0) throw new HttpError(422, 'social_instagram_needs_image');
    if (caption.length > IG_CAPTION_MAX) throw new HttpError(422, 'social_caption_too_long');
    if ((caption.match(/(^|\s)#\w/g) ?? []).length > IG_HASHTAGS_MAX) throw new HttpError(422, 'social_too_many_hashtags');
  }
  if (hasFb && input.link && input.mediaIds.length > 0) throw new HttpError(422, 'social_link_with_media');
  for (const id of input.mediaIds) if (!(await isJpegImage(db, id))) throw new HttpError(422, 'social_media_invalid');

  const seen = new Set<string>();
  return assets.flatMap((a): SocialTarget[] => {
    const k = a._id.toHexString();
    if (seen.has(k)) return [];
    seen.add(k);
    return [{ assetId: a._id, kind: a.kind, metaId: a.metaId, name: a.name, username: a.username, status: 'pending', attempts: 0 }];
  });
}

function scheduleDate(iso: string | undefined): Date | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  const now = Date.now();
  if (d.getTime() < now + 60_000) throw new HttpError(422, 'social_schedule_past');
  if (d.getTime() > now + 75 * 86_400_000) throw new HttpError(422, 'social_schedule_far');
  return d;
}

const EDITABLE = ['draft', 'scheduled', 'failed'];

/** Scheduler endpoint for an external cron (GitHub Actions every 5 min, or Vercel Cron). Shared-secret protected. */
async function cron({ req }: Ctx) {
  const secret = env().CRON_SECRET;
  if (!secret) throw new HttpError(503, 'cron_not_configured');
  const auth = String(req.headers.authorization ?? '');
  if (!auth.startsWith('Bearer ') || !safeEqual(auth.slice(7), secret)) throw new HttpError(401, 'unauthorized');
  return runDuePosts(await getDb(), 45_000);
}

export const socialRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'social/targets',
    auth: true,
    handler: async () => {
      const assets = await (await getDb()).collection<MetaAssetDoc>(C.metaAssets).find({}).sort({ kind: 1, name: 1 }).toArray();
      return {
        items: assets.map((a) => ({
          id: a._id.toHexString(),
          kind: a.kind,
          name: a.name,
          username: a.username ?? null,
          pictureUrl: a.pictureUrl ?? null,
          parentMetaId: a.parentMetaId ?? null,
          metaId: a.metaId,
          status: a.status,
        })),
      };
    },
  },
  {
    method: 'GET',
    pattern: 'social/posts',
    auth: true,
    handler: async ({ query }) => {
      const q = parseQuery(z.object({ status: z.enum(['draft', 'scheduled', 'publishing', 'published', 'partial', 'failed']).optional(), q: z.string().trim().max(100).optional(), ...pageParams }), query);
      const filter: Filter<SocialPostDoc> = {};
      if (q.status) filter.status = q.status;
      if (q.q) filter.text = { $regex: escapeRegex(q.q), $options: 'i' };
      const col = (await getDb()).collection<SocialPostDoc>(C.socialPosts);
      const [items, total] = await Promise.all([
        col.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).toArray(),
        col.countDocuments(filter),
      ]);
      return { items: items.map(dto), total, page: q.page, pageSize: q.pageSize };
    },
  },
  {
    method: 'GET',
    pattern: 'social/posts/:id',
    auth: true,
    handler: async ({ params }) => {
      const p = await (await getDb()).collection<SocialPostDoc>(C.socialPosts).findOne({ _id: parseId(params.id) });
      if (!p) throw new HttpError(404, 'social_post_not_found');
      return { post: dto(p) };
    },
  },
  {
    method: 'POST',
    pattern: 'social/posts',
    auth: true,
    handler: async ({ body, user, res }) => {
      const input = postSchema.parse(body);
      const scheduledAt = scheduleDate(input.scheduleAt);
      const targets = await buildTargets(input);
      const now = new Date();
      const doc: SocialPostDoc = {
        _id: new ObjectId(),
        status: scheduledAt ? 'scheduled' : 'draft',
        text: input.text,
        instagramText: input.instagramText || undefined,
        link: input.link || undefined,
        mediaIds: input.mediaIds,
        scheduledAt,
        targets,
        createdBy: new ObjectId(user!.id),
        createdByName: user!.name,
        createdAt: now,
        updatedAt: now,
      };
      await (await getDb()).collection<SocialPostDoc>(C.socialPosts).insertOne(doc);
      res.status(201);
      return { post: dto(doc) };
    },
  },
  {
    method: 'PUT',
    pattern: 'social/posts/:id',
    auth: true,
    handler: async ({ params, body }) => {
      const id = parseId(params.id);
      const input = postSchema.parse(body);
      const col = (await getDb()).collection<SocialPostDoc>(C.socialPosts);
      const existing = await col.findOne({ _id: id });
      if (!existing) throw new HttpError(404, 'social_post_not_found');
      if (!EDITABLE.includes(existing.status) || existing.targets.some((t) => t.status === 'published')) throw new HttpError(409, 'social_not_editable');
      const scheduledAt = scheduleDate(input.scheduleAt);
      const targets = await buildTargets(input);
      const r = await col.updateOne(
        { _id: id, status: { $in: EDITABLE } },
        {
          $set: { status: scheduledAt ? 'scheduled' : 'draft', text: input.text, instagramText: input.instagramText || undefined, link: input.link || undefined, mediaIds: input.mediaIds, targets, updatedAt: new Date(), ...(scheduledAt ? { scheduledAt } : {}) },
          ...(scheduledAt ? {} : { $unset: { scheduledAt: '' } }),
        },
      );
      if (r.matchedCount !== 1) throw new HttpError(409, 'social_not_editable');
      return { post: dto((await col.findOne({ _id: id })) as SocialPostDoc) };
    },
  },
  {
    // Publishes now (or retries failed targets of a failed/partial post). Targets already published are never repeated.
    method: 'POST',
    pattern: 'social/posts/:id/publish',
    auth: true,
    handler: async ({ params }) => {
      const post = await publishNow(await getDb(), parseId(params.id));
      if (!post) throw new HttpError(409, 'social_busy_or_done');
      return { post: dto(post) };
    },
  },
  {
    method: 'POST',
    pattern: 'social/posts/:id/unschedule',
    auth: true,
    handler: async ({ params }) => {
      const col = (await getDb()).collection<SocialPostDoc>(C.socialPosts);
      const id = parseId(params.id);
      const r = await col.updateOne({ _id: id, status: 'scheduled' }, { $set: { status: 'draft', updatedAt: new Date() }, $unset: { scheduledAt: '' } });
      if (r.matchedCount !== 1) throw new HttpError(409, 'social_not_editable');
      return { post: dto((await col.findOne({ _id: id })) as SocialPostDoc) };
    },
  },
  {
    // Removes the local record of a post that was not (fully) published. Posts live on Facebook/Instagram
    // independently; deleting a published post must be done there.
    method: 'DELETE',
    pattern: 'social/posts/:id',
    auth: true,
    handler: async ({ params }) => {
      const r = await (await getDb()).collection<SocialPostDoc>(C.socialPosts).deleteOne({ _id: parseId(params.id), status: { $in: ['draft', 'scheduled', 'failed'] } });
      if (r.deletedCount !== 1) throw new HttpError(409, 'social_not_editable');
      return { ok: true };
    },
  },
  {
    // PUBLIC (no session): Meta downloads post images from here. The HMAC signature in ?sig= is the access control.
    method: 'GET',
    pattern: 'media/:file',
    handler: async ({ res, params, query }) => {
      const m = /^([a-f0-9]{24})\.jpg$/.exec(params.file ?? '');
      const sig = query.get('sig') ?? '';
      if (!m || !verifyMedia(m[1]!, sig)) throw new HttpError(404, 'not_found');
      const id = new ObjectId(m[1]);
      const bucket = imageBucket(await getDb());
      const file = await bucket.find({ _id: id }).limit(1).next();
      if ((file?.metadata as { contentType?: string } | undefined)?.contentType !== 'image/jpeg') throw new HttpError(404, 'not_found');
      const chunks: Buffer[] = [];
      for await (const c of bucket.openDownloadStream(id)) chunks.push(c as Buffer);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.status(200).end(Buffer.concat(chunks));
    },
  },
  { method: 'GET', pattern: 'cron/publish', handler: cron },
  { method: 'POST', pattern: 'cron/publish', handler: cron },
];
