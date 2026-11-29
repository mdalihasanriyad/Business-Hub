import { createHash, randomBytes } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { decryptSecret } from '../crypto';
import { C, getDb, type MetaAssetDoc, type MetaConnectionDoc, type MetaEventDoc, type MetaOauthStateDoc } from '../db';
import { env } from '../env';
import { HttpError, type Route } from '../http';
import { graph, GraphError } from '../meta/graph';
import { checkAsset, completeOAuth, connectionToken, loginUrl, missingEnv, redirectUriFor, REQUIRED_SCOPES, syncPages, webhookUrlFor } from '../meta/service';
import { parseId } from '../validators';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');

/** Meta errors are shown to the admin with Meta's own message; tokens are never part of them. */
function mapGraph(e: unknown): unknown {
  if (!(e instanceof GraphError)) return e;
  return new HttpError(e.needsReauth ? 401 : 502, e.needsReauth ? 'meta_reauth' : 'meta_error', undefined, { metaCode: e.code ?? 0, detail: e.message.slice(0, 200) });
}
function requireConfigured(): void {
  const m = missingEnv();
  if (m.length) throw new HttpError(503, 'meta_not_configured', undefined, { missing: m.join(', ') });
}

const assetDto = (a: MetaAssetDoc) => ({
  id: a._id.toHexString(),
  kind: a.kind,
  metaId: a.metaId,
  name: a.name,
  username: a.username ?? null,
  category: a.category ?? null,
  pictureUrl: a.pictureUrl ?? null,
  parentMetaId: a.parentMetaId ?? null,
  tasks: a.tasks,
  status: a.status,
  lastError: a.lastError ?? null,
  lastCheckedAt: a.lastCheckedAt.toISOString(),
  connectedAt: a.connectedAt.toISOString(),
});

export const metaRoutes: Route[] = [
  {
    method: 'GET',
    pattern: 'meta/status',
    auth: true,
    roles: ['admin'],
    handler: async ({ req }) => {
      const e = env();
      const db = await getDb();
      const [connection, assets, events, last] = await Promise.all([
        db.collection<MetaConnectionDoc>(C.metaConnections).findOne({}, { sort: { updatedAt: -1 } }),
        db.collection<MetaAssetDoc>(C.metaAssets).find({}).sort({ kind: 1, name: 1 }).toArray(),
        db.collection<MetaEventDoc>(C.metaEvents).estimatedDocumentCount(),
        db.collection<MetaEventDoc>(C.metaEvents).findOne({}, { sort: { receivedAt: -1 }, projection: { receivedAt: 1 } }),
      ]);
      const missing = missingEnv();
      return {
        configured: missing.length === 0,
        missingEnv: missing,
        loginMode: e.META_CONFIG_ID ? 'config' : 'scope',
        graphVersion: e.META_GRAPH_VERSION,
        redirectUri: redirectUriFor(req),
        requiredScopes: REQUIRED_SCOPES,
        webhook: { url: webhookUrlFor(req), verifyTokenSet: Boolean(e.META_WEBHOOK_VERIFY_TOKEN), events, lastEventAt: last ? last.receivedAt.toISOString() : null },
        connection: connection
          ? {
              fbUserId: connection.fbUserId,
              name: connection.name,
              grantedScopes: connection.grantedScopes,
              // with a Facebook Login for Business configuration the permission list comes from the configuration
              missingScopes: REQUIRED_SCOPES.filter((s) => !connection.grantedScopes.includes(s)),
              tokenExpiresAt: connection.tokenExpiresAt ? connection.tokenExpiresAt.toISOString() : null,
              dataAccessExpiresAt: connection.dataAccessExpiresAt ? connection.dataAccessExpiresAt.toISOString() : null,
              connectedAt: connection.connectedAt.toISOString(),
            }
          : null,
        assets: assets.map(assetDto),
      };
    },
  },
  {
    // Returns the Facebook consent URL. The single-use `state` is bound to the signed-in admin and expires in 10 minutes.
    method: 'POST',
    pattern: 'meta/connect',
    auth: true,
    roles: ['admin'],
    handler: async ({ req, user }) => {
      requireConfigured();
      const state = randomBytes(32).toString('base64url');
      const redirectUri = redirectUriFor(req);
      await (await getDb())
        .collection<MetaOauthStateDoc>(C.metaOauthStates)
        .insertOne({ _id: sha(state), userId: new ObjectId(user!.id), redirectUri, expiresAt: new Date(Date.now() + 10 * 60_000) });
      return { url: loginUrl(state, redirectUri) };
    },
  },
  {
    // Facebook redirects the browser here. The session cookie is SameSite=Strict and is not sent on this
    // cross-site navigation, so the single-use state (created by an authenticated admin) is what authorises it.
    method: 'GET',
    pattern: 'meta/callback',
    handler: async ({ res, query }) => {
      const back = (result: string, extra?: string) => {
        res.statusCode = 302;
        res.setHeader('Location', `/settings?tab=integrations&meta=${result}${extra ? `&reason=${extra}` : ''}`);
        res.setHeader('Cache-Control', 'no-store');
        res.end();
      };
      const code = query.get('code');
      const state = query.get('state');
      if (query.get('error')) return back('error', 'denied');
      if (!code || !state) return back('error', 'state');
      const db = await getDb();
      const saved = await db.collection<MetaOauthStateDoc>(C.metaOauthStates).findOneAndDelete({ _id: sha(state), expiresAt: { $gt: new Date() } });
      if (!saved) return back('error', 'state');
      try {
        requireConfigured();
        const r = await completeOAuth(db, code, saved.redirectUri, saved.userId);
        return back(r.pages === 0 ? 'error' : 'connected', r.pages === 0 ? 'no_pages' : undefined);
      } catch (e) {
        console.error('Meta OAuth failed:', e instanceof GraphError ? `${e.code ?? ''} ${e.message}` : e instanceof Error ? e.message : 'unknown');
        return back('error', 'exchange');
      }
    },
  },
  {
    // Re-reads the Pages the connected Facebook user can manage (new Pages, renamed Pages, lost access).
    method: 'POST',
    pattern: 'meta/sync',
    auth: true,
    roles: ['admin'],
    handler: async () => {
      requireConfigured();
      const db = await getDb();
      const connection = await db.collection<MetaConnectionDoc>(C.metaConnections).findOne({}, { sort: { updatedAt: -1 } });
      if (!connection) throw new HttpError(409, 'meta_not_connected');
      try {
        return await syncPages(db, connection, connectionToken(connection));
      } catch (e) {
        throw mapGraph(e);
      }
    },
  },
  {
    method: 'POST',
    pattern: 'meta/assets/:id/check',
    auth: true,
    roles: ['admin'],
    handler: async ({ params }) => {
      requireConfigured();
      const db = await getDb();
      const asset = await db.collection<MetaAssetDoc>(C.metaAssets).findOne({ _id: parseId(params.id) });
      if (!asset) throw new HttpError(404, 'meta_asset_not_found');
      try {
        return { asset: assetDto(await checkAsset(db, asset)) };
      } catch (e) {
        throw mapGraph(e);
      }
    },
  },
  {
    // Disconnect one Page (and its Instagram account) or one Instagram account from this app.
    method: 'DELETE',
    pattern: 'meta/assets/:id',
    auth: true,
    roles: ['admin'],
    handler: async ({ params }) => {
      const db = await getDb();
      const assets = db.collection<MetaAssetDoc>(C.metaAssets);
      const asset = await assets.findOne({ _id: parseId(params.id) });
      if (!asset) throw new HttpError(404, 'meta_asset_not_found');
      if (asset.kind === 'page') {
        if (asset.tokenEnc) {
          // best effort: stop Meta sending this Page's webhooks to us
          await graph(`/${asset.metaId}/subscribed_apps`, { method: 'DELETE', token: decryptSecret(asset.tokenEnc) }).catch(() => undefined);
        }
        await assets.deleteMany({ $or: [{ _id: asset._id }, { kind: 'instagram', parentMetaId: asset.metaId }] });
      } else {
        await assets.deleteOne({ _id: asset._id });
      }
      return { ok: true };
    },
  },
  {
    // Removes every connected asset and the stored Facebook user token, and revokes the app's permissions at Meta.
    method: 'DELETE',
    pattern: 'meta/connection',
    auth: true,
    roles: ['admin'],
    handler: async () => {
      const db = await getDb();
      const connections = db.collection<MetaConnectionDoc>(C.metaConnections);
      const all = await connections.find({}).toArray();
      for (const c of all) {
        try {
          await graph(`/${c.fbUserId}/permissions`, { method: 'DELETE', token: connectionToken(c) });
        } catch {
          /* token already invalid or Meta unreachable — local removal below is what matters */
        }
      }
      await db.collection<MetaAssetDoc>(C.metaAssets).deleteMany({});
      await connections.deleteMany({});
      return { ok: true };
    },
  },
];

