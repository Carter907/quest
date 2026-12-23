export type GraphStatus = 'pending' | 'active' | 'suspended' | 'deleted';

/** Stored in Cloudflare Workers KV under `graph:<graph_id>`. */
export interface GraphPointerRecord {
  graph_id: string;
  active_release: string | null;
  previous_release: string | null;
  viewer_version: string;
  status: GraphStatus;
  embed_origins: string[];
  manage_token_hash: string;
  auth_policy: null;
  updated_at: string;
}

/** Stored in Cloudflare Workers KV under `viewer:latest`. */
export interface ViewerLatestRecord {
  version: string;
  updated_at: string;
}

/** Public-safe graph summary returned by Publish API (omits manage_token_hash). */
export interface PublicGraphInfo {
  graph_id: string;
  url: string;
  active_release: string | null;
  previous_release: string | null;
  viewer_version: string;
  status: GraphStatus;
  embed_origins: string[];
  updated_at: string;
}

export interface ListGraphsResponse {
  graphs: PublicGraphInfo[];
}

export interface CreateGraphRequest {
  embed_origins?: string[];
  viewer_version?: string;
}

export interface CreateGraphResponse {
  graph_id: string;
  url: string;
  manage_token: string;
  viewer_version: string;
  embed_origins: string[];
  status: GraphStatus;
  updated_at: string;
}

export interface InitReleaseFileSpec {
  path: string;
  size: number;
  content_type: string;
  sha256?: string;
}

export interface InitReleaseRequest {
  release_hash: string;
  files: InitReleaseFileSpec[];
}

export interface PresignedUploadEntry {
  path: string;
  key: string;
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expires_at: string;
}

export interface InitReleaseResponse {
  graph_id: string;
  release_hash: string;
  uploads: PresignedUploadEntry[];
}

export interface CommitReleaseRequest {
  embed_origins?: string[];
  viewer_version?: string;
  expected_files?: string[];
}

export interface CommitReleaseResponse {
  graph_id: string;
  url: string;
  active_release: string;
  previous_release: string | null;
  viewer_version: string;
  embed_origins: string[];
  status: GraphStatus;
  updated_at: string;
}

export interface RollbackRequest {
  release_hash?: string;
}

export interface UpdateSettingsRequest {
  embed_origins?: string[];
  viewer_version?: string;
  status?: 'active' | 'suspended';
}

export interface UpdateViewerLatestRequest {
  version: string;
}

export function graphKVKey(graphId: string): string {
  return `graph:${graphId}`;
}

export const VIEWER_LATEST_KV_KEY = 'viewer:latest';

export function buildGraphUrl(graphId: string, baseDomain: string): string {
  const cleanDomain = baseDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return `https://${graphId}.${cleanDomain}`;
}

export function toPublicGraphInfo(record: GraphPointerRecord, baseDomain: string): PublicGraphInfo {
  return {
    graph_id: record.graph_id,
    url: buildGraphUrl(record.graph_id, baseDomain),
    active_release: record.active_release,
    previous_release: record.previous_release,
    viewer_version: record.viewer_version,
    status: record.status,
    embed_origins: record.embed_origins || [],
    updated_at: record.updated_at
  };
}
