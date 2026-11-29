export interface MetaAsset {
  id: string;
  kind: 'page' | 'instagram';
  metaId: string;
  name: string;
  username: string | null;
  category: string | null;
  pictureUrl: string | null;
  parentMetaId: string | null;
  tasks: string[];
  status: 'active' | 'needs_reauth';
  lastError: string | null;
  lastCheckedAt: string;
  connectedAt: string;
}
export interface MetaStatus {
  configured: boolean;
  missingEnv: string[];
  loginMode: 'scope' | 'config';
  graphVersion: string;
  redirectUri: string;
  requiredScopes: string[];
  webhook: { url: string; verifyTokenSet: boolean; events: number; lastEventAt: string | null };
  connection: {
    fbUserId: string;
    name: string;
    grantedScopes: string[];
    missingScopes: string[];
    tokenExpiresAt: string | null;
    dataAccessExpiresAt: string | null;
    connectedAt: string;
  } | null;
  assets: MetaAsset[];
}
