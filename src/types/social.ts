export type SocialStatus = 'draft' | 'scheduled' | 'publishing' | 'published' | 'partial' | 'failed';
export const SOCIAL_STATUSES: SocialStatus[] = ['draft', 'scheduled', 'publishing', 'published', 'partial', 'failed'];
export type TargetStatus = 'pending' | 'publishing' | 'published' | 'failed';

export interface SocialTarget {
  assetId: string;
  kind: 'page' | 'instagram';
  name: string;
  username: string | null;
  status: TargetStatus;
  permalink: string | null;
  error: string | null;
  attempts: number;
  publishedAt: string | null;
}
export interface SocialPost {
  id: string;
  status: SocialStatus;
  text: string;
  instagramText: string | null;
  link: string | null;
  mediaIds: string[];
  scheduledAt: string | null;
  targets: SocialTarget[];
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}
export interface SocialAsset {
  id: string;
  kind: 'page' | 'instagram';
  name: string;
  username: string | null;
  pictureUrl: string | null;
  parentMetaId: string | null;
  metaId: string;
  status: 'active' | 'needs_reauth';
}
export const IG_MAX_IMAGES = 10;
export const IG_CAPTION_MAX = 2200;
export const IG_HASHTAGS_MAX = 30;
