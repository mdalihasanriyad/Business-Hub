import { ObjectId, type Db } from 'mongodb';
import { decryptSecret } from '../crypto';
import { C, type MetaAssetDoc, type SocialPostDoc, type SocialStatus, type SocialTarget } from '../db';
import { graph, GraphError } from '../meta/graph';
import { isPublicHttps, mediaUrl, publicBase } from './media';

const STALE_MS = 10 * 60_000;
const POLL_MS = 2_000;
const POLL_LIMIT_MS = 25_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class PublishError extends Error {}

function describe(e: unknown): string {
  if (e instanceof GraphError) return `Meta${e.code ? ` ${e.code}` : ''}: ${e.message}`.slice(0, 400);
  return (e instanceof Error ? e.message : 'Unknown error').slice(0, 400);
}

async function waitFinished(containerId: string, token: string): Promise<void> {
  const start = Date.now();
  for (;;) {
    const r = await graph<{ status_code?: string; status?: string }>(`/${containerId}`, { token, params: { fields: 'status_code,status' } });
    if (r.status_code === 'FINISHED' || r.status_code === 'PUBLISHED') return;
    if (r.status_code === 'ERROR' || r.status_code === 'EXPIRED') throw new PublishError(`Instagram could not process the media (${r.status ?? r.status_code})`);
    if (Date.now() - start > POLL_LIMIT_MS) throw new PublishError('Instagram is still processing the media; retry in a minute');
    await sleep(POLL_MS);
  }
}

async function publishFacebook(page: MetaAssetDoc, post: SocialPostDoc, urls: string[]): Promise<{ externalId: string; permalink?: string }> {
  if (!page.tokenEnc) throw new PublishError('No Page access token — reconnect Facebook');
  const token = decryptSecret(page.tokenEnc);
  let externalId: string;
  if (urls.length === 0) {
    const r = await graph<{ id: string }>(`/${page.metaId}/feed`, { method: 'POST', token, params: { message: post.text, link: post.link } });
    externalId = r.id;
  } else if (urls.length === 1) {
    const r = await graph<{ id: string; post_id?: string }>(`/${page.metaId}/photos`, { method: 'POST', token, params: { url: urls[0], caption: post.text, published: 'true' } });
    externalId = r.post_id ?? r.id;
  } else {
    // multi-photo post: upload each photo unpublished, then attach them all to one feed post
    const ids: string[] = [];
    for (const url of urls) {
      const r = await graph<{ id: string }>(`/${page.metaId}/photos`, { method: 'POST', token, params: { url, published: 'false' } });
      ids.push(r.id);
    }
    const r = await graph<{ id: string }>(`/${page.metaId}/feed`, {
      method: 'POST',
      token,
      params: { message: post.text, attached_media: JSON.stringify(ids.map((id) => ({ media_fbid: id }))) },
    });
    externalId = r.id;
  }
  const link = await graph<{ permalink_url?: string }>(`/${externalId}`, { token, params: { fields: 'permalink_url' } }).catch(() => ({ permalink_url: undefined }));
  return { externalId, permalink: link.permalink_url ? (link.permalink_url.startsWith('http') ? link.permalink_url : `https://www.facebook.com${link.permalink_url}`) : undefined };
}

async function publishInstagram(ig: MetaAssetDoc, page: MetaAssetDoc | null, post: SocialPostDoc, urls: string[]): Promise<{ externalId: string; permalink?: string }> {
  if (!page?.tokenEnc) throw new PublishError("No access token for this account's Page — reconnect Facebook");
  if (urls.length === 0) throw new PublishError('Instagram posts need at least one image');
  const token = decryptSecret(page.tokenEnc);
  const caption = post.instagramText ?? post.text;
  let containerId: string;
  if (urls.length === 1) {
    containerId = (await graph<{ id: string }>(`/${ig.metaId}/media`, { method: 'POST', token, params: { image_url: urls[0], caption } })).id;
  } else {
    const children: string[] = [];
    for (const url of urls) {
      const c = await graph<{ id: string }>(`/${ig.metaId}/media`, { method: 'POST', token, params: { image_url: url, is_carousel_item: 'true' } });
      await waitFinished(c.id, token);
      children.push(c.id);
    }
    containerId = (await graph<{ id: string }>(`/${ig.metaId}/media`, { method: 'POST', token, params: { media_type: 'CAROUSEL', children: children.join(','), caption } })).id;
  }
  await waitFinished(containerId, token);
  const pub = await graph<{ id: string }>(`/${ig.metaId}/media_publish`, { method: 'POST', token, params: { creation_id: containerId } });
  const m = await graph<{ permalink?: string }>(`/${pub.id}`, { token, params: { fields: 'permalink' } }).catch(() => ({ permalink: undefined }));
  return { externalId: pub.id, permalink: m.permalink };
}

export const finalStatus = (targets: SocialTarget[]): SocialStatus => {
  const done = targets.filter((t) => t.status === 'published').length;
  return done === targets.length ? 'published' : done > 0 ? 'partial' : 'failed';
};

/**
 * Publishes every target that is not yet published. Safe to run again for failed/partial posts: a target that
 * already succeeded is never published twice. The caller must already have claimed the post (status 'publishing').
 */
export async function publishClaimed(db: Db, post: SocialPostDoc): Promise<SocialPostDoc> {
  const posts = db.collection<SocialPostDoc>(C.socialPosts);
  const assets = db.collection<MetaAssetDoc>(C.metaAssets);
  const targets = post.targets.map((t) => ({ ...t }));
  const save = () => posts.updateOne({ _id: post._id }, { $set: { targets, updatedAt: new Date(), lockedAt: new Date() } });

  const base = publicBase();
  const imagesOk = post.mediaIds.length === 0 || isPublicHttps(base);
  const urls = imagesOk && post.mediaIds.length > 0 ? post.mediaIds.map((id) => mediaUrl(base as string, id)) : [];

  for (const t of targets) {
    if (t.status === 'published') continue;
    t.attempts += 1;
    t.error = undefined;
    if (!imagesOk) {
      t.status = 'failed';
      t.error = 'Images need a public https address: set PUBLIC_BASE_URL to your site (or tunnel) URL';
      continue;
    }
    t.status = 'publishing';
    await save();
    try {
      const asset = await assets.findOne({ _id: t.assetId });
      if (!asset || asset.status !== 'active') throw new PublishError('This account is not connected or needs reconnecting');
      const parent = asset.kind === 'instagram' ? await assets.findOne({ kind: 'page', metaId: asset.parentMetaId }) : null;
      const r = asset.kind === 'page' ? await publishFacebook(asset, post, urls) : await publishInstagram(asset, parent, post, urls);
      t.status = 'published';
      t.externalId = r.externalId;
      t.permalink = r.permalink;
      t.publishedAt = new Date();
    } catch (e) {
      t.status = 'failed';
      t.error = describe(e);
      if (e instanceof GraphError && e.needsReauth) {
        const now = new Date();
        await assets.updateOne({ _id: t.assetId }, { $set: { status: 'needs_reauth', lastError: e.message.slice(0, 200), updatedAt: now } });
      }
    }
    await save();
  }

  const status = finalStatus(targets);
  await posts.updateOne(
    { _id: post._id },
    { $set: { targets, status, updatedAt: new Date(), ...(status === 'published' ? { publishedAt: new Date() } : {}) }, $unset: { lockedAt: '' } },
  );
  return (await posts.findOne({ _id: post._id })) as SocialPostDoc;
}

/** Claims a draft/scheduled/failed/partial post and publishes it now. Returns null when it is busy or already done. */
export async function publishNow(db: Db, id: ObjectId): Promise<SocialPostDoc | null> {
  const claimed = await db
    .collection<SocialPostDoc>(C.socialPosts)
    .findOneAndUpdate(
      { _id: id, status: { $in: ['draft', 'scheduled', 'failed', 'partial'] } },
      { $set: { status: 'publishing', lockedAt: new Date(), updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
  return claimed ? publishClaimed(db, claimed) : null;
}

/** A function that died mid-publish leaves the post 'publishing'. We cannot know whether Meta accepted the call, so
 *  the in-flight target is marked failed (never silently re-published) and the owner can check the Page and retry. */
export async function recoverStale(db: Db): Promise<number> {
  const posts = db.collection<SocialPostDoc>(C.socialPosts);
  const stale = await posts.find({ status: 'publishing', lockedAt: { $lt: new Date(Date.now() - STALE_MS) } }).toArray();
  for (const p of stale) {
    const targets = p.targets.map((t) => (t.status === 'publishing' ? { ...t, status: 'failed' as const, error: 'Interrupted while publishing. Check the Page/Instagram account before retrying to avoid a duplicate.' } : t));
    await posts.updateOne({ _id: p._id }, { $set: { targets, status: finalStatus(targets), updatedAt: new Date() }, $unset: { lockedAt: '' } });
  }
  return stale.length;
}

/** Publishes scheduled posts that are due. Called by the cron endpoint (every few minutes) and by the dev server. */
export async function runDuePosts(db: Db, budgetMs = 45_000): Promise<{ processed: number; published: number; failed: number }> {
  const start = Date.now();
  await recoverStale(db);
  const posts = db.collection<SocialPostDoc>(C.socialPosts);
  const out = { processed: 0, published: 0, failed: 0 };
  while (Date.now() - start < budgetMs) {
    const claimed = await posts.findOneAndUpdate(
      { status: 'scheduled', scheduledAt: { $lte: new Date() } },
      { $set: { status: 'publishing', lockedAt: new Date(), updatedAt: new Date() } },
      { sort: { scheduledAt: 1 }, returnDocument: 'after' },
    );
    if (!claimed) break;
    const done = await publishClaimed(db, claimed);
    out.processed += 1;
    if (done.status === 'published') out.published += 1;
    else out.failed += 1;
  }
  return out;
}
