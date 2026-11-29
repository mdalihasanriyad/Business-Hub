import { ObjectId, type Db } from 'mongodb';
import type { VercelRequest } from '@vercel/node';
import { decryptSecret, encryptSecret, encryptionReady } from '../crypto';
import { C, type MetaAssetDoc, type MetaConnectionDoc } from '../db';
import { env } from '../env';
import { graph, GraphError } from './graph';

/**
 * Permissions for Phase 2 (publishing, inbox, comments, insights). With Standard Access (the default) they
 * work without App Review for Pages/Instagram accounts of people who have a role on the Meta app.
 */
export const REQUIRED_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_metadata',
  'pages_manage_posts',
  'pages_manage_engagement',
  'pages_messaging',
  'read_insights',
  'instagram_basic',
  'instagram_content_publish',
  'instagram_manage_comments',
  'instagram_manage_messages',
  'instagram_manage_insights',
  'business_management',
];

export function missingEnv(): string[] {
  const e = env();
  const m: string[] = [];
  if (!e.META_APP_ID) m.push('META_APP_ID');
  if (!e.META_APP_SECRET) m.push('META_APP_SECRET');
  if (!encryptionReady()) m.push('TOKEN_ENCRYPTION_KEY');
  return m;
}

function origin(req: VercelRequest): string {
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost:5173').split(',')[0]!.trim();
  const local = /^(localhost|127\.|\[::1\])/.test(host);
  const proto = String(req.headers['x-forwarded-proto'] ?? (local ? 'http' : 'https')).split(',')[0]!.trim();
  return `${proto}://${host}`;
}
/** Must be listed under "Valid OAuth Redirect URIs" in the Meta app. */
export const redirectUriFor = (req: VercelRequest): string => env().META_REDIRECT_URI ?? `${origin(req)}/api/meta/callback`;
export const webhookUrlFor = (req: VercelRequest): string => `${new URL(redirectUriFor(req)).origin}/api/webhooks/meta`;

/** Facebook Login for Business uses a saved configuration (config_id); classic Facebook Login uses a scope list. */
export function loginUrl(state: string, redirectUri: string): string {
  const e = env();
  const u = new URL(`https://www.facebook.com/${e.META_GRAPH_VERSION}/dialog/oauth`);
  u.searchParams.set('client_id', e.META_APP_ID ?? '');
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('state', state);
  u.searchParams.set('response_type', 'code');
  if (e.META_CONFIG_ID) {
    u.searchParams.set('config_id', e.META_CONFIG_ID);
    u.searchParams.set('override_default_response_type', 'true');
  } else {
    u.searchParams.set('scope', REQUIRED_SCOPES.join(','));
  }
  return u.toString();
}

interface TokenResponse {
  access_token: string;
  expires_in?: number;
}
interface PageNode {
  id: string;
  name: string;
  category?: string;
  tasks?: string[];
  access_token?: string;
  picture?: { data?: { url?: string } };
  instagram_business_account?: { id: string; username?: string; name?: string; profile_picture_url?: string };
}

const PAGE_FIELDS =
  'id,name,category,tasks,access_token,picture.width(120){url},instagram_business_account{id,username,name,profile_picture_url}';

/** Reads every Page the user granted (with its Page token and linked Instagram account) and stores/updates them. */
export async function syncPages(db: Db, connection: MetaConnectionDoc, userToken: string): Promise<{ pages: number; instagram: number }> {
  const pages: PageNode[] = [];
  let after: string | undefined;
  for (let i = 0; i < 10; i++) {
    const r = await graph<{ data: PageNode[]; paging?: { cursors?: { after?: string }; next?: string } }>('/me/accounts', {
      token: userToken,
      params: { fields: PAGE_FIELDS, limit: 50, after },
    });
    pages.push(...r.data);
    if (!r.paging?.next) break;
    after = r.paging.cursors?.after;
  }

  const assets = db.collection<MetaAssetDoc>(C.metaAssets);
  const now = new Date();
  const pageIds: string[] = [];
  const igIds: string[] = [];
  for (const p of pages) {
    pageIds.push(p.id);
    await assets.updateOne(
      { kind: 'page', metaId: p.id },
      {
        $set: {
          connectionId: connection._id,
          name: p.name,
          category: p.category,
          pictureUrl: p.picture?.data?.url,
          tasks: p.tasks ?? [],
          // without a Page token the user lacks the tasks needed to act for this Page
          tokenEnc: p.access_token ? encryptSecret(p.access_token) : undefined,
          status: p.access_token ? 'active' : 'needs_reauth',
          lastError: p.access_token ? undefined : 'no_page_token',
          lastCheckedAt: now,
          updatedAt: now,
        },
        $setOnInsert: { connectedBy: connection.connectedBy, connectedAt: now },
      },
      { upsert: true },
    );
    const ig = p.instagram_business_account;
    if (ig) {
      igIds.push(ig.id);
      await assets.updateOne(
        { kind: 'instagram', metaId: ig.id },
        {
          $set: {
            connectionId: connection._id,
            parentMetaId: p.id,
            name: ig.name ?? ig.username ?? ig.id,
            username: ig.username,
            pictureUrl: ig.profile_picture_url,
            tasks: p.tasks ?? [],
            status: p.access_token ? 'active' : 'needs_reauth',
            lastError: p.access_token ? undefined : 'no_page_token',
            lastCheckedAt: now,
            updatedAt: now,
          },
          $setOnInsert: { connectedBy: connection.connectedBy, connectedAt: now },
        },
        { upsert: true },
      );
    }
  }
  // Assets of this connection that Meta no longer returns (access removed in Facebook) must be reconnected.
  await assets.updateMany(
    { connectionId: connection._id, kind: 'page', metaId: { $nin: pageIds } },
    { $set: { status: 'needs_reauth', lastError: 'not_returned_by_meta', updatedAt: now } },
  );
  await assets.updateMany(
    { connectionId: connection._id, kind: 'instagram', metaId: { $nin: igIds } },
    { $set: { status: 'needs_reauth', lastError: 'not_returned_by_meta', updatedAt: now } },
  );
  return { pages: pages.length, instagram: igIds.length };
}

/** Exchanges the OAuth code, stores the (encrypted) user token, and imports the user's Pages and Instagram accounts. */
export async function completeOAuth(db: Db, code: string, redirectUri: string, adminId: ObjectId): Promise<{ pages: number; instagram: number }> {
  const e = env();
  const base = { client_id: e.META_APP_ID, client_secret: e.META_APP_SECRET };
  const short = await graph<TokenResponse>('/oauth/access_token', { params: { ...base, redirect_uri: redirectUri, code } });
  let token = short.access_token;
  let expiresIn = short.expires_in;
  try {
    // user tokens last ~1 hour; trade for a ~60-day one. (Some token types are already long-lived.)
    const long = await graph<TokenResponse>('/oauth/access_token', { params: { ...base, grant_type: 'fb_exchange_token', fb_exchange_token: token } });
    token = long.access_token;
    expiresIn = long.expires_in ?? expiresIn;
  } catch (err) {
    if (!(err instanceof GraphError)) throw err;
  }

  const me = await graph<{ id: string; name: string }>('/me', { token, params: { fields: 'id,name' } });
  const dbg = await graph<{ data: { scopes?: string[]; expires_at?: number; data_access_expires_at?: number } }>('/debug_token', {
    params: { input_token: token, access_token: `${e.META_APP_ID}|${e.META_APP_SECRET}` },
  });
  const now = new Date();
  const expiresAt = dbg.data.expires_at ? new Date(dbg.data.expires_at * 1000) : expiresIn ? new Date(now.getTime() + expiresIn * 1000) : null;
  const connections = db.collection<MetaConnectionDoc>(C.metaConnections);
  await connections.updateOne(
    { fbUserId: me.id },
    {
      $set: {
        name: me.name,
        tokenEnc: encryptSecret(token),
        tokenExpiresAt: expiresAt,
        dataAccessExpiresAt: dbg.data.data_access_expires_at ? new Date(dbg.data.data_access_expires_at * 1000) : null,
        grantedScopes: dbg.data.scopes ?? [],
        connectedBy: adminId,
        updatedAt: now,
      },
      $setOnInsert: { connectedAt: now },
    },
    { upsert: true },
  );
  const connection = (await connections.findOne({ fbUserId: me.id })) as MetaConnectionDoc;
  return syncPages(db, connection, token);
}

export const connectionToken = (c: MetaConnectionDoc): string => decryptSecret(c.tokenEnc);

/** Calls Meta with the asset's token to confirm it still works; flips the status accordingly. */
export async function checkAsset(db: Db, asset: MetaAssetDoc): Promise<MetaAssetDoc> {
  const assets = db.collection<MetaAssetDoc>(C.metaAssets);
  const owner = asset.kind === 'page' ? asset : await assets.findOne({ kind: 'page', metaId: asset.parentMetaId });
  const now = new Date();
  try {
    if (!owner?.tokenEnc) throw new GraphError(400, 'no_page_token', 190);
    const token = decryptSecret(owner.tokenEnc);
    await graph(`/${asset.metaId}`, { token, params: { fields: asset.kind === 'page' ? 'id,name' : 'id,username' } });
    await assets.updateOne({ _id: asset._id }, { $set: { status: 'active', lastCheckedAt: now, updatedAt: now }, $unset: { lastError: '' } });
  } catch (err) {
    if (!(err instanceof GraphError)) throw err;
    const reauth = err.needsReauth;
    await assets.updateOne(
      { _id: asset._id },
      { $set: { ...(reauth ? { status: 'needs_reauth' as const } : {}), lastError: err.message.slice(0, 200), lastCheckedAt: now, updatedAt: now } },
    );
    if (!reauth) throw err; // transient (rate limit, network): report it but keep the status
  }
  return (await assets.findOne({ _id: asset._id })) as MetaAssetDoc;
}
