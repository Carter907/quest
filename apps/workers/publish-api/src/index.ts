import {
  VIEWER_LATEST_KV_KEY,
  buildGraphUrl,
  generateGraphId,
  generateManageToken,
  graphKVKey,
  isValidGraphId,
  isValidReleaseHash,
  isValidViewerVersion,
  normalizeSafeRelPath,
  presignR2PutUrl,
  sha256Hex,
  timingSafeEqual,
  toPublicGraphInfo,
  validateEmbedOrigins,
  validateInitReleaseRequest,
  type CommitReleaseRequest,
  type CommitReleaseResponse,
  type CreateGraphRequest,
  type CreateGraphResponse,
  type ExecutionContext,
  type GraphPointerRecord,
  type InitReleaseRequest,
  type InitReleaseResponse,
  type KVNamespace,
  type ListGraphsResponse,
  type PresignedUploadEntry,
  type PublicGraphInfo,
  type R2Bucket,
  type RollbackRequest,
  type ScheduledController,
  type UpdateSettingsRequest,
  type UpdateViewerLatestRequest,
  type ViewerLatestRecord
} from '../../shared/src/index.ts';

export interface PublishApiEnv {
  GRAPHS_KV: KVNamespace;
  GRAPHS_BUCKET: R2Bucket;
  BASE_DOMAIN: string;
  PUBLISHER_API_KEY: string;
  R2_ACCOUNT_ID: string;
  R2_BUCKET_NAME: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_ENDPOINT?: string;
  PRESIGN_EXPIRES_SECONDS?: string;
  GC_RETENTION_DAYS?: string;
}

type AuthRole = 'publisher' | 'manage';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload, null, 2) + '\n', {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

function errorResponse(status: number, message: string): Response {
  return jsonResponse({ error: message }, status);
}

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token || null;
}

function isPublisherToken(token: string | null, env: PublishApiEnv): boolean {
  if (!token || !env.PUBLISHER_API_KEY) return false;
  return timingSafeEqual(token, env.PUBLISHER_API_KEY);
}

async function authorizeGraphToken(
  token: string | null,
  record: GraphPointerRecord,
  env: PublishApiEnv
): Promise<AuthRole | null> {
  if (!token) return null;
  if (isPublisherToken(token, env)) return 'publisher';
  const hashed = await sha256Hex(token);
  if (timingSafeEqual(hashed, record.manage_token_hash)) {
    return 'manage';
  }
  return null;
}

async function parseOptionalJSON<T>(request: Request): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const text = await request.text();
  if (!text.trim()) {
    return { ok: true, data: {} as T };
  }
  try {
    return { ok: true, data: JSON.parse(text) as T };
  } catch {
    return { ok: false, error: 'invalid JSON request body' };
  }
}

async function deletePrefixFromR2(bucket: R2Bucket, prefix: string): Promise<number> {
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix, cursor, limit: 1000 });
    if (listed.objects.length > 0) {
      await bucket.delete(listed.objects.map((o) => o.key));
      deleted += listed.objects.length;
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return deleted;
}

async function handleCreateGraph(request: Request, env: PublishApiEnv): Promise<Response> {
  const token = extractBearerToken(request);
  if (!isPublisherToken(token, env)) {
    return errorResponse(401, 'valid publisher API key required');
  }

  const parsed = await parseOptionalJSON<CreateGraphRequest>(request);
  if (!parsed.ok) return errorResponse(400, parsed.error);

  const originsCheck = validateEmbedOrigins(parsed.data.embed_origins);
  if (!originsCheck.ok) return errorResponse(400, originsCheck.error);

  const viewerVersion = (parsed.data.viewer_version || 'latest').trim();
  if (!isValidViewerVersion(viewerVersion)) {
    return errorResponse(400, 'invalid viewer_version format');
  }

  // Generate collision-free graph_id
  let graphId = generateGraphId();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await env.GRAPHS_KV.get(graphKVKey(graphId));
    if (!existing) break;
    graphId = generateGraphId();
  }

  const manageToken = generateManageToken();
  const manageTokenHash = await sha256Hex(manageToken);
  const nowIso = new Date().toISOString();

  const record: GraphPointerRecord = {
    graph_id: graphId,
    active_release: null,
    previous_release: null,
    viewer_version: viewerVersion,
    status: 'pending',
    embed_origins: originsCheck.origins,
    manage_token_hash: manageTokenHash,
    auth_policy: null,
    updated_at: nowIso
  };

  await env.GRAPHS_KV.put(graphKVKey(graphId), JSON.stringify(record));

  const resp: CreateGraphResponse = {
    graph_id: graphId,
    url: buildGraphUrl(graphId, env.BASE_DOMAIN),
    manage_token: manageToken,
    viewer_version: record.viewer_version,
    embed_origins: record.embed_origins,
    status: record.status,
    updated_at: nowIso
  };
  return jsonResponse(resp, 201);
}

async function handleGetGraph(
  request: Request,
  graphId: string,
  env: PublishApiEnv
): Promise<Response> {
  if (!isValidGraphId(graphId)) return errorResponse(404, 'graph not found');
  const record = await env.GRAPHS_KV.get<GraphPointerRecord>(graphKVKey(graphId), 'json');
  if (!record) return errorResponse(404, 'graph not found');

  const role = await authorizeGraphToken(extractBearerToken(request), record, env);
  if (!role) return errorResponse(401, 'unauthorized');

  return jsonResponse(toPublicGraphInfo(record, env.BASE_DOMAIN), 200);
}

async function handleInitRelease(
  request: Request,
  graphId: string,
  env: PublishApiEnv
): Promise<Response> {
  if (!isValidGraphId(graphId)) return errorResponse(404, 'graph not found');
  const record = await env.GRAPHS_KV.get<GraphPointerRecord>(graphKVKey(graphId), 'json');
  if (!record) return errorResponse(404, 'graph not found');

  const role = await authorizeGraphToken(extractBearerToken(request), record, env);
  if (!role) return errorResponse(401, 'unauthorized');
  if (record.status === 'deleted') {
    return errorResponse(410, 'graph has been deleted');
  }

  const parsed = await parseOptionalJSON<InitReleaseRequest>(request);
  if (!parsed.ok) return errorResponse(400, parsed.error);

  const validation = validateInitReleaseRequest(parsed.data);
  if (!validation.ok) return errorResponse(400, validation.error);

  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) {
    return errorResponse(500, 'R2 presigning credentials are not configured');
  }

  const expiresInSeconds = env.PRESIGN_EXPIRES_SECONDS
    ? parseInt(env.PRESIGN_EXPIRES_SECONDS, 10)
    : 900;
  const now = new Date();
  const uploads: PresignedUploadEntry[] = [];

  for (const fileSpec of parsed.data.files) {
    const cleanPath = normalizeSafeRelPath(fileSpec.path)!;
    const key = `graphs/${graphId}/releases/${parsed.data.release_hash}/${cleanPath}`;
    const contentType = (fileSpec.content_type || 'application/octet-stream').trim();

    const signed = await presignR2PutUrl(
      {
        accountId: env.R2_ACCOUNT_ID,
        bucketName: env.R2_BUCKET_NAME,
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
        endpoint: env.R2_ENDPOINT,
        expiresInSeconds: Number.isFinite(expiresInSeconds) ? expiresInSeconds : 900
      },
      key,
      contentType,
      now
    );

    uploads.push({
      path: cleanPath,
      key,
      upload_url: signed.uploadUrl,
      method: 'PUT',
      headers: signed.headers,
      expires_at: signed.expiresAt
    });
  }

  const resp: InitReleaseResponse = {
    graph_id: graphId,
    release_hash: parsed.data.release_hash,
    uploads
  };
  return jsonResponse(resp, 200);
}

async function handleCommitRelease(
  request: Request,
  graphId: string,
  releaseHash: string,
  env: PublishApiEnv
): Promise<Response> {
  if (!isValidGraphId(graphId)) return errorResponse(404, 'graph not found');
  if (!isValidReleaseHash(releaseHash)) {
    return errorResponse(400, 'invalid release_hash format');
  }

  const record = await env.GRAPHS_KV.get<GraphPointerRecord>(graphKVKey(graphId), 'json');
  if (!record) return errorResponse(404, 'graph not found');

  const role = await authorizeGraphToken(extractBearerToken(request), record, env);
  if (!role) return errorResponse(401, 'unauthorized');
  if (record.status === 'deleted') {
    return errorResponse(410, 'graph has been deleted');
  }

  const parsed = await parseOptionalJSON<CommitReleaseRequest>(request);
  if (!parsed.ok) return errorResponse(400, parsed.error);

  let nextEmbedOrigins = record.embed_origins || [];
  if (parsed.data.embed_origins !== undefined) {
    const originsCheck = validateEmbedOrigins(parsed.data.embed_origins);
    if (!originsCheck.ok) return errorResponse(400, originsCheck.error);
    nextEmbedOrigins = originsCheck.origins;
  }

  let nextViewerVersion = record.viewer_version || 'latest';
  if (parsed.data.viewer_version !== undefined) {
    const v = parsed.data.viewer_version.trim();
    if (!isValidViewerVersion(v)) return errorResponse(400, 'invalid viewer_version format');
    nextViewerVersion = v;
  }

  // Verify manifest.json exists in R2 before swapping active_release
  const releasePrefix = `graphs/${graphId}/releases/${releaseHash}`;
  const manifestHead = await env.GRAPHS_BUCKET.head(`${releasePrefix}/manifest.json`);
  if (!manifestHead) {
    return errorResponse(400, `release ${releaseHash} is missing manifest.json in object storage`);
  }

  if (Array.isArray(parsed.data.expected_files)) {
    for (const rawFile of parsed.data.expected_files) {
      const clean = normalizeSafeRelPath(rawFile);
      if (!clean) return errorResponse(400, `invalid expected_files path: ${rawFile}`);
      const head = await env.GRAPHS_BUCKET.head(`${releasePrefix}/${clean}`);
      if (!head) {
        return errorResponse(400, `release ${releaseHash} is missing expected file: ${clean}`);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const prevRelease =
    record.active_release && record.active_release !== releaseHash
      ? record.active_release
      : record.previous_release;

  const updated: GraphPointerRecord = {
    ...record,
    active_release: releaseHash,
    previous_release: prevRelease,
    viewer_version: nextViewerVersion,
    embed_origins: nextEmbedOrigins,
    status: record.status === 'suspended' ? 'suspended' : 'active',
    updated_at: nowIso
  };

  await env.GRAPHS_KV.put(graphKVKey(graphId), JSON.stringify(updated));

  const resp: CommitReleaseResponse = {
    graph_id: graphId,
    url: buildGraphUrl(graphId, env.BASE_DOMAIN),
    active_release: releaseHash,
    previous_release: updated.previous_release,
    viewer_version: updated.viewer_version,
    embed_origins: updated.embed_origins,
    status: updated.status,
    updated_at: nowIso
  };
  return jsonResponse(resp, 200);
}

async function handleRollback(
  request: Request,
  graphId: string,
  env: PublishApiEnv
): Promise<Response> {
  if (!isValidGraphId(graphId)) return errorResponse(404, 'graph not found');
  const record = await env.GRAPHS_KV.get<GraphPointerRecord>(graphKVKey(graphId), 'json');
  if (!record) return errorResponse(404, 'graph not found');

  const role = await authorizeGraphToken(extractBearerToken(request), record, env);
  if (!role) return errorResponse(401, 'unauthorized');
  if (record.status === 'deleted') {
    return errorResponse(410, 'graph has been deleted');
  }

  const parsed = await parseOptionalJSON<RollbackRequest>(request);
  if (!parsed.ok) return errorResponse(400, parsed.error);

  const targetRelease = (parsed.data.release_hash || record.previous_release || '').trim();
  if (!targetRelease) {
    return errorResponse(400, 'no previous release available to roll back to');
  }
  if (!isValidReleaseHash(targetRelease)) {
    return errorResponse(400, 'invalid release_hash format');
  }

  const head = await env.GRAPHS_BUCKET.head(
    `graphs/${graphId}/releases/${targetRelease}/manifest.json`
  );
  if (!head) {
    return errorResponse(404, `target release ${targetRelease} not found in storage`);
  }

  const nowIso = new Date().toISOString();
  const updated: GraphPointerRecord = {
    ...record,
    previous_release:
      record.active_release && record.active_release !== targetRelease
        ? record.active_release
        : record.previous_release,
    active_release: targetRelease,
    updated_at: nowIso
  };

  await env.GRAPHS_KV.put(graphKVKey(graphId), JSON.stringify(updated));

  const resp: CommitReleaseResponse = {
    graph_id: graphId,
    url: buildGraphUrl(graphId, env.BASE_DOMAIN),
    active_release: targetRelease,
    previous_release: updated.previous_release,
    viewer_version: updated.viewer_version,
    embed_origins: updated.embed_origins,
    status: updated.status,
    updated_at: nowIso
  };
  return jsonResponse(resp, 200);
}

async function handleUpdateSettings(
  request: Request,
  graphId: string,
  env: PublishApiEnv
): Promise<Response> {
  if (!isValidGraphId(graphId)) return errorResponse(404, 'graph not found');
  const record = await env.GRAPHS_KV.get<GraphPointerRecord>(graphKVKey(graphId), 'json');
  if (!record) return errorResponse(404, 'graph not found');

  const role = await authorizeGraphToken(extractBearerToken(request), record, env);
  if (!role) return errorResponse(401, 'unauthorized');
  if (record.status === 'deleted') {
    return errorResponse(410, 'graph has been deleted');
  }

  const parsed = await parseOptionalJSON<UpdateSettingsRequest>(request);
  if (!parsed.ok) return errorResponse(400, parsed.error);

  const updated: GraphPointerRecord = { ...record };

  if (parsed.data.embed_origins !== undefined) {
    const originsCheck = validateEmbedOrigins(parsed.data.embed_origins);
    if (!originsCheck.ok) return errorResponse(400, originsCheck.error);
    updated.embed_origins = originsCheck.origins;
  }

  if (parsed.data.viewer_version !== undefined) {
    const v = parsed.data.viewer_version.trim();
    if (!isValidViewerVersion(v)) return errorResponse(400, 'invalid viewer_version format');
    updated.viewer_version = v;
  }

  if (parsed.data.status !== undefined) {
    if (role !== 'publisher') {
      return errorResponse(403, 'only publisher API key may change graph suspension status');
    }
    if (parsed.data.status !== 'active' && parsed.data.status !== 'suspended') {
      return errorResponse(400, 'status must be "active" or "suspended"');
    }
    updated.status = parsed.data.status;
  }

  updated.updated_at = new Date().toISOString();
  await env.GRAPHS_KV.put(graphKVKey(graphId), JSON.stringify(updated));

  return jsonResponse(toPublicGraphInfo(updated, env.BASE_DOMAIN), 200);
}

async function handleDeleteGraph(
  request: Request,
  graphId: string,
  env: PublishApiEnv,
  ctx?: ExecutionContext
): Promise<Response> {
  if (!isValidGraphId(graphId)) return errorResponse(404, 'graph not found');
  const record = await env.GRAPHS_KV.get<GraphPointerRecord>(graphKVKey(graphId), 'json');
  if (!record) return errorResponse(404, 'graph not found');

  const role = await authorizeGraphToken(extractBearerToken(request), record, env);
  if (!role) return errorResponse(401, 'unauthorized');

  const nowIso = new Date().toISOString();
  const updated: GraphPointerRecord = {
    ...record,
    active_release: null,
    previous_release: null,
    status: 'deleted',
    updated_at: nowIso
  };
  await env.GRAPHS_KV.put(graphKVKey(graphId), JSON.stringify(updated));

  const cleanupPromise = deletePrefixFromR2(env.GRAPHS_BUCKET, `graphs/${graphId}/`);
  if (ctx) {
    ctx.waitUntil(cleanupPromise);
  } else {
    await cleanupPromise;
  }

  return jsonResponse({ graph_id: graphId, status: 'deleted', updated_at: nowIso }, 200);
}

async function handleListGraphs(
  request: Request,
  env: PublishApiEnv
): Promise<Response> {
  const token = extractBearerToken(request);
  if (!isPublisherToken(token, env)) {
    return errorResponse(401, 'valid publisher API key required');
  }

  const url = new URL(request.url);
  const includeDeleted = url.searchParams.get('include_deleted') === 'true';

  const graphs: PublicGraphInfo[] = [];
  let kvCursor: string | undefined;

  do {
    const listedKeys = await env.GRAPHS_KV.list({ prefix: 'graph:', cursor: kvCursor, limit: 1000 });
    const records = await Promise.all(
      listedKeys.keys.map((k) => env.GRAPHS_KV.get<GraphPointerRecord>(k.name, 'json'))
    );
    for (const record of records) {
      if (!record) continue;
      if (!includeDeleted && record.status === 'deleted') continue;
      graphs.push(toPublicGraphInfo(record, env.BASE_DOMAIN));
    }
    kvCursor = listedKeys.list_complete ? undefined : listedKeys.cursor;
  } while (kvCursor);

  graphs.sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  const response: ListGraphsResponse = { graphs };
  return jsonResponse(response, 200);
}

async function handleUpdateViewerLatest(
  request: Request,
  env: PublishApiEnv
): Promise<Response> {
  const token = extractBearerToken(request);
  if (!isPublisherToken(token, env)) {
    return errorResponse(401, 'valid publisher API key required');
  }

  const parsed = await parseOptionalJSON<UpdateViewerLatestRequest>(request);
  if (!parsed.ok) return errorResponse(400, parsed.error);

  const version = (parsed.data.version || '').trim();
  if (!version || version === 'latest' || !isValidViewerVersion(version)) {
    return errorResponse(400, 'version must be a concrete valid viewer version');
  }

  const indexHead = await env.GRAPHS_BUCKET.head(`viewer/${version}/index.html`);
  if (!indexHead) {
    return errorResponse(400, `viewer/${version}/index.html not found in R2 bucket`);
  }

  const payload: ViewerLatestRecord = {
    version,
    updated_at: new Date().toISOString()
  };
  await env.GRAPHS_KV.put(VIEWER_LATEST_KV_KEY, JSON.stringify(payload));
  return jsonResponse(payload, 200);
}

/**
 * Deletes unreferenced release objects older than GC_RETENTION_DAYS (default 14 days),
 * always keeping active_release and previous_release intact.
 */
export async function runGarbageCollection(
  env: PublishApiEnv,
  now: Date = new Date()
): Promise<{ graphsScanned: number; objectsDeleted: number }> {
  const retentionDays = env.GC_RETENTION_DAYS ? parseInt(env.GC_RETENTION_DAYS, 10) : 14;
  const cutoffMs = now.getTime() - (Number.isFinite(retentionDays) ? retentionDays : 14) * 86400 * 1000;

  let graphsScanned = 0;
  let objectsDeleted = 0;
  let kvCursor: string | undefined;

  do {
    const listedKeys = await env.GRAPHS_KV.list({ prefix: 'graph:', cursor: kvCursor, limit: 1000 });
    for (const k of listedKeys.keys) {
      const record = await env.GRAPHS_KV.get<GraphPointerRecord>(k.name, 'json');
      if (!record) continue;
      graphsScanned++;

      const keep = new Set<string>();
      if (record.active_release) keep.add(record.active_release);
      if (record.previous_release) keep.add(record.previous_release);

      const basePrefix = `graphs/${record.graph_id}/releases/`;
      let r2Cursor: string | undefined;
      do {
        const objs = await env.GRAPHS_BUCKET.list({ prefix: basePrefix, cursor: r2Cursor, limit: 1000 });
        const toDelete: string[] = [];
        for (const obj of objs.objects) {
          const rest = obj.key.slice(basePrefix.length);
          const slashIdx = rest.indexOf('/');
          const relHash = slashIdx >= 0 ? rest.slice(0, slashIdx) : rest;
          if (!keep.has(relHash) && obj.uploaded.getTime() < cutoffMs) {
            toDelete.push(obj.key);
          }
        }
        if (toDelete.length > 0) {
          await env.GRAPHS_BUCKET.delete(toDelete);
          objectsDeleted += toDelete.length;
        }
        r2Cursor = objs.truncated ? objs.cursor : undefined;
      } while (r2Cursor);
    }
    kvCursor = listedKeys.list_complete ? undefined : listedKeys.cursor;
  } while (kvCursor);

  return { graphsScanned, objectsDeleted };
}

export async function handlePublishRequest(
  request: Request,
  env: PublishApiEnv,
  ctx?: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'GET' && pathname === '/healthz') {
    return jsonResponse({ ok: true });
  }

  if (pathname === '/v1/graphs') {
    if (method === 'GET') return handleListGraphs(request, env);
    if (method === 'POST') return handleCreateGraph(request, env);
    return errorResponse(405, 'method not allowed');
  }

  if (method === 'PUT' && pathname === '/v1/viewer/latest') {
    return handleUpdateViewerLatest(request, env);
  }

  const graphMatch = pathname.match(/^\/v1\/graphs\/([^/]+)$/);
  if (graphMatch) {
    const graphId = graphMatch[1];
    if (method === 'GET') return handleGetGraph(request, graphId, env);
    if (method === 'DELETE') return handleDeleteGraph(request, graphId, env, ctx);
    return errorResponse(405, 'method not allowed');
  }

  const initMatch = pathname.match(/^\/v1\/graphs\/([^/]+)\/releases\/init$/);
  if (initMatch) {
    if (method === 'POST') return handleInitRelease(request, initMatch[1], env);
    return errorResponse(405, 'method not allowed');
  }

  const commitMatch = pathname.match(/^\/v1\/graphs\/([^/]+)\/releases\/([^/]+)\/commit$/);
  if (commitMatch) {
    if (method === 'POST') return handleCommitRelease(request, commitMatch[1], commitMatch[2], env);
    return errorResponse(405, 'method not allowed');
  }

  const rollbackMatch = pathname.match(/^\/v1\/graphs\/([^/]+)\/rollback$/);
  if (rollbackMatch) {
    if (method === 'POST') return handleRollback(request, rollbackMatch[1], env);
    return errorResponse(405, 'method not allowed');
  }

  const settingsMatch = pathname.match(/^\/v1\/graphs\/([^/]+)\/settings$/);
  if (settingsMatch) {
    if (method === 'PATCH') return handleUpdateSettings(request, settingsMatch[1], env);
    return errorResponse(405, 'method not allowed');
  }

  return errorResponse(404, 'endpoint not found');
}

export default {
  async fetch(
    request: Request,
    env: PublishApiEnv,
    ctx: ExecutionContext
  ): Promise<Response> {
    return handlePublishRequest(request, env, ctx);
  },

  async scheduled(
    _controller: ScheduledController,
    env: PublishApiEnv,
    ctx: ExecutionContext
  ): Promise<void> {
    ctx.waitUntil(runGarbageCollection(env));
  }
};
