import {
  VIEWER_LATEST_KV_KEY,
  applySecurityHeaders,
  extractGraphIdFromHost,
  genericNotFoundResponse,
  graphKVKey,
  normalizeSafeRelPath,
  type CacheLike,
  type ExecutionContext,
  type GraphPointerRecord,
  type KVNamespace,
  type R2Bucket,
  type ViewerLatestRecord
} from '../../shared/src/index.ts';

export interface EdgeRouterEnv {
  GRAPHS_KV: KVNamespace;
  GRAPHS_BUCKET: R2Bucket;
  BASE_DOMAIN: string;
  DEFAULT_VIEWER_VERSION?: string;
}

interface ResolvedRoute {
  r2Key: string;
  cacheKey: string;
  etag: string;
  browserCacheControl: string;
  edgeCacheControl: string;
  fallbackContentType: string;
}

function guessContentType(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.html')) return 'text/html; charset=utf-8';
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.woff2')) return 'font/woff2';
  if (lower.endsWith('.woff')) return 'font/woff';
  if (lower.endsWith('.ttf')) return 'font/ttf';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.txt')) return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
}

function getDefaultCache(): CacheLike | null {
  const g = globalThis as unknown as { caches?: { default?: CacheLike } };
  return g.caches?.default ?? null;
}

function matchesIfNoneMatch(headerVal: string | null, etag: string): boolean {
  if (!headerVal) return false;
  const trimmed = headerVal.trim();
  if (trimmed === '*') return true;
  return trimmed
    .split(',')
    .map((part) => part.trim().replace(/^W\//, ''))
    .includes(etag);
}

async function resolveViewerVersion(
  record: GraphPointerRecord,
  env: EdgeRouterEnv
): Promise<string> {
  if (record.viewer_version && record.viewer_version !== 'latest') {
    return record.viewer_version;
  }
  const latest = await env.GRAPHS_KV.get<ViewerLatestRecord>(VIEWER_LATEST_KV_KEY, 'json');
  if (latest?.version) {
    return latest.version;
  }
  return env.DEFAULT_VIEWER_VERSION || 'v0.5.0';
}

function resolveRoute(
  pathname: string,
  graphId: string,
  activeRelease: string,
  viewerVersion: string
): ResolvedRoute | null {
  if (pathname.includes('\0') || pathname.includes('\\') || pathname.includes('..')) {
    return null;
  }

  // 1. Per-graph compiled data & media: /data/*
  if (pathname === '/data' || pathname.startsWith('/data/')) {
    const rawSub = pathname.slice('/data/'.length);
    const subpath = normalizeSafeRelPath(rawSub);
    if (!subpath) {
      return null;
    }
    const isEntrypoint = subpath === 'manifest.json' || subpath === 'items.json';
    return {
      r2Key: `graphs/${graphId}/releases/${activeRelease}/${subpath}`,
      cacheKey: `https://cache.internal/data/${graphId}/${activeRelease}/${subpath}`,
      etag: `"${activeRelease}"`,
      browserCacheControl: isEntrypoint
        ? 'public, max-age=0, must-revalidate'
        : 'public, max-age=3600',
      edgeCacheControl: 'public, max-age=31536000, immutable',
      fallbackContentType: guessContentType(subpath)
    };
  }

  // 2. Shared versioned viewer assets: /assets/*
  if (pathname.startsWith('/assets/')) {
    const rawSub = pathname.slice('/assets/'.length);
    const subpath = normalizeSafeRelPath(rawSub);
    if (!subpath) {
      return null;
    }
    return {
      r2Key: `viewer/${viewerVersion}/assets/${subpath}`,
      cacheKey: `https://cache.internal/viewer/${viewerVersion}/assets/${subpath}`,
      etag: `"${viewerVersion}"`,
      browserCacheControl: 'public, max-age=31536000, immutable',
      edgeCacheControl: 'public, max-age=31536000, immutable',
      fallbackContentType: guessContentType(subpath)
    };
  }

  // 3. Root and client-side SPA routes (/guide/:id, /quizzes/:id, etc.) -> shared viewer index.html
  return {
    r2Key: `viewer/${viewerVersion}/index.html`,
    cacheKey: `https://cache.internal/viewer/${viewerVersion}/index.html`,
    etag: `"${viewerVersion}"`,
    browserCacheControl: 'public, max-age=0, must-revalidate',
    edgeCacheControl: 'public, max-age=31536000, immutable',
    fallbackContentType: 'text/html; charset=utf-8'
  };
}

/**
 * Google and Bing may crawl, because they obey `noindex` only on pages they can read.
 * A blocked page can still be listed by its address when another site links to it.
 * Every other crawler stays blocked, since `noindex` covers search results and nothing else.
 */
const ROBOTS_TXT = `User-agent: Googlebot
User-agent: bingbot
Allow: /

User-agent: *
Disallow: /
`;

export async function handleEdgeRequest(
  request: Request,
  env: EdgeRouterEnv,
  ctx?: ExecutionContext,
  cacheOverride?: CacheLike | null
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const headers = new Headers({
      Allow: 'GET, HEAD',
      'Content-Type': 'text/plain; charset=utf-8'
    });
    applySecurityHeaders(headers);
    return new Response('Method Not Allowed\n', { status: 405, headers });
  }

  const url = new URL(request.url);
  const hostHeader = request.headers.get('host') || url.host;
  const graphId = extractGraphIdFromHost(hostHeader, env.BASE_DOMAIN);
  if (!graphId) {
    return genericNotFoundResponse();
  }

  // Synthetic /robots.txt on every valid graph subdomain (before KV lookup to save reads)
  if (url.pathname === '/robots.txt') {
    const headers = new Headers({
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400'
    });
    applySecurityHeaders(headers);
    return new Response(request.method === 'HEAD' ? null : ROBOTS_TXT, {
      status: 200,
      headers
    });
  }

  const record = await env.GRAPHS_KV.get<GraphPointerRecord>(graphKVKey(graphId), 'json');
  if (!record || record.status !== 'active' || !record.active_release) {
    return genericNotFoundResponse();
  }

  const viewerVersion = await resolveViewerVersion(record, env);
  const resolved = resolveRoute(url.pathname, graphId, record.active_release, viewerVersion);
  if (!resolved) {
    return genericNotFoundResponse();
  }

  const embedOrigins = record.embed_origins || [];

  // Conditional request fast-path
  if (matchesIfNoneMatch(request.headers.get('if-none-match'), resolved.etag)) {
    const headers = new Headers({
      ETag: resolved.etag,
      'Cache-Control': resolved.browserCacheControl
    });
    applySecurityHeaders(headers, embedOrigins);
    return new Response(null, { status: 304, headers });
  }

  const edgeCache = cacheOverride !== undefined ? cacheOverride : getDefaultCache();
  let cachedResp: Response | undefined;
  if (edgeCache) {
    cachedResp = await edgeCache.match(resolved.cacheKey);
  }

  let body: BodyInit | null = null;
  let contentType = resolved.fallbackContentType;

  if (cachedResp) {
    contentType = cachedResp.headers.get('content-type') || contentType;
    body = request.method === 'HEAD' ? null : cachedResp.body;
  } else {
    const obj = await env.GRAPHS_BUCKET.get(resolved.r2Key);
    if (!obj) {
      return genericNotFoundResponse();
    }

    contentType = obj.httpMetadata?.contentType || resolved.fallbackContentType;

    if (edgeCache) {
      const payload = await obj.arrayBuffer();
      const toCache = new Response(payload.slice(0), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': resolved.edgeCacheControl,
          ETag: resolved.etag
        }
      });
      const putPromise = edgeCache.put(resolved.cacheKey, toCache);
      if (ctx) {
        ctx.waitUntil(putPromise);
      } else {
        await putPromise;
      }
      body = request.method === 'HEAD' ? null : payload;
    } else {
      body = request.method === 'HEAD' ? null : obj.body;
    }
  }

  const responseHeaders = new Headers({
    'Content-Type': contentType,
    'Cache-Control': resolved.browserCacheControl,
    ETag: resolved.etag
  });
  applySecurityHeaders(responseHeaders, embedOrigins);

  return new Response(body, {
    status: 200,
    headers: responseHeaders
  });
}

export default {
  async fetch(
    request: Request,
    env: EdgeRouterEnv,
    ctx: ExecutionContext
  ): Promise<Response> {
    return handleEdgeRequest(request, env, ctx);
  }
};
