import type { InitReleaseRequest } from './types.ts';

export const GRAPH_ID_RE = /^[a-z2-7]{26}$/;
export const RELEASE_HASH_RE = /^[a-f0-9]{16,64}$/;
export const VIEWER_VERSION_RE = /^(latest|[a-zA-Z0-9][a-zA-Z0-9._-]{0,63})$/;

export const MAX_BUNDLE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_FILE_COUNT = 2000;
export const MAX_EMBED_ORIGINS = 20;

export const RESERVED_SUBDOMAINS = new Set([
  'www',
  'api',
  'admin',
  'app',
  'cdn',
  'static',
  'assets',
  'auth',
  'login',
  'status'
]);

const ALLOWED_DATA_EXTENSIONS = new Set([
  '.json',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.webp',
  '.avif',
  '.pdf',
  '.mp3',
  '.wav',
  '.ogg',
  '.mp4',
  '.webm',
  '.woff',
  '.woff2',
  '.txt'
]);

export function isValidGraphId(id: string): boolean {
  return GRAPH_ID_RE.test(id) && !RESERVED_SUBDOMAINS.has(id);
}

export function isValidReleaseHash(hash: string): boolean {
  return RELEASE_HASH_RE.test(hash);
}

export function isValidViewerVersion(version: string): boolean {
  return VIEWER_VERSION_RE.test(version);
}

/**
 * Extracts a single-label base32 graph_id from the HTTP Host header relative to baseDomain.
 * Rejects apex requests, multi-level subdomains, reserved labels, and malformed IDs.
 */
export function extractGraphIdFromHost(rawHost: string, baseDomain: string): string | null {
  if (!rawHost || !baseDomain) return null;
  const host = rawHost.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  const suffix = '.' + baseDomain.trim().toLowerCase().replace(/^\.+/, '').replace(/\.$/, '');

  if (!host.endsWith(suffix) || host.length <= suffix.length) {
    return null;
  }

  const label = host.slice(0, host.length - suffix.length);
  if (label.includes('.')) {
    // Reject multi-level subdomains like a.b.graphs.example.com
    return null;
  }
  if (!isValidGraphId(label)) {
    return null;
  }
  return label;
}

/**
 * Normalizes a relative path and rejects traversal attempts, null bytes, or backslashes.
 */
export function normalizeSafeRelPath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes('\0') || rawPath.includes('\\')) {
    return null;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) {
    return null;
  }

  const trimmed = decoded.replace(/^\/+/, '');
  if (!trimmed) return '';

  const segments = trimmed.split('/');
  const clean: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      return null;
    }
    clean.push(seg);
  }
  return clean.join('/');
}

/**
 * Validates optional LMS iframe embed origins (strict HTTPS origins only).
 */
export function validateEmbedOrigins(
  rawOrigins: unknown
): { ok: true; origins: string[] } | { ok: false; error: string } {
  if (rawOrigins === undefined || rawOrigins === null) {
    return { ok: true, origins: [] };
  }
  if (!Array.isArray(rawOrigins)) {
    return { ok: false, error: 'embed_origins must be an array of HTTPS origin strings' };
  }
  if (rawOrigins.length > MAX_EMBED_ORIGINS) {
    return { ok: false, error: `embed_origins cannot exceed ${MAX_EMBED_ORIGINS} entries` };
  }

  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of rawOrigins) {
    if (typeof item !== 'string') {
      return { ok: false, error: 'each embed_origins entry must be a string' };
    }
    const trimmed = item.trim();
    if (!trimmed) continue;
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { ok: false, error: `invalid origin URL: ${trimmed}` };
    }
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: `embed_origins must use https://: ${trimmed}` };
    }
    if (parsed.pathname !== '/' && parsed.pathname !== '') {
      return { ok: false, error: `embed_origins must be bare origins without paths: ${trimmed}` };
    }
    if (parsed.search || parsed.hash || parsed.username || parsed.password) {
      return { ok: false, error: `embed_origins must be bare origins without credentials/query/hash: ${trimmed}` };
    }
    const normalized = parsed.origin;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      clean.push(normalized);
    }
  }
  return { ok: true, origins: clean };
}

export interface ReleaseValidationLimits {
  maxBundleBytes?: number;
  maxFileCount?: number;
}

/**
 * Validates an InitReleaseRequest against size, file-count, path safety, and allowed extensions.
 */
export function validateInitReleaseRequest(
  req: InitReleaseRequest,
  limits: ReleaseValidationLimits = {}
): { ok: true } | { ok: false; error: string } {
  const maxBytes = limits.maxBundleBytes ?? MAX_BUNDLE_BYTES;
  const maxFiles = limits.maxFileCount ?? MAX_FILE_COUNT;

  if (!req || typeof req !== 'object') {
    return { ok: false, error: 'request body must be a JSON object' };
  }
  if (!isValidReleaseHash(req.release_hash || '')) {
    return { ok: false, error: 'release_hash must be 16-64 lowercase hex characters' };
  }
  if (!Array.isArray(req.files) || req.files.length === 0) {
    return { ok: false, error: 'files array must contain at least manifest.json' };
  }
  if (req.files.length > maxFiles) {
    return { ok: false, error: `file count (${req.files.length}) exceeds limit (${maxFiles})` };
  }

  let totalBytes = 0;
  let hasManifest = false;
  const seenPaths = new Set<string>();

  for (const f of req.files) {
    if (!f || typeof f.path !== 'string') {
      return { ok: false, error: 'each file entry must include a string path' };
    }
    const cleanPath = normalizeSafeRelPath(f.path);
    if (!cleanPath) {
      return { ok: false, error: `invalid or unsafe file path: ${f.path}` };
    }
    if (seenPaths.has(cleanPath)) {
      return { ok: false, error: `duplicate file path: ${cleanPath}` };
    }
    seenPaths.add(cleanPath);

    if (typeof f.size !== 'number' || !Number.isFinite(f.size) || f.size < 0) {
      return { ok: false, error: `invalid file size for ${cleanPath}` };
    }
    totalBytes += f.size;
    if (totalBytes > maxBytes) {
      return { ok: false, error: `total bundle size exceeds limit (${maxBytes} bytes)` };
    }

    const dotIdx = cleanPath.lastIndexOf('.');
    const ext = dotIdx >= 0 ? cleanPath.slice(dotIdx).toLowerCase() : '';
    if (!ALLOWED_DATA_EXTENSIONS.has(ext)) {
      return { ok: false, error: `disallowed file extension for data release: ${cleanPath}` };
    }

    if (cleanPath === 'manifest.json') {
      hasManifest = true;
    }
  }

  if (!hasManifest) {
    return { ok: false, error: 'release manifest must include manifest.json' };
  }

  return { ok: true };
}
