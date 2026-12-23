import { sha256Hex, toHex } from './crypto.ts';

export interface R2PresignConfig {
  accountId: string;
  bucketName: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Optional custom S3 endpoint override (defaults to https://<accountId>.r2.cloudflarestorage.com). */
  endpoint?: string;
  /** Expiry in seconds (default 900 = 15 minutes). */
  expiresInSeconds?: number;
}

export interface PresignedPutResult {
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: string;
}

async function hmacSha256(key: Uint8Array, message: string): Promise<Uint8Array> {
  const keyBuf = new ArrayBuffer(key.byteLength);
  new Uint8Array(keyBuf).set(key);
  const msgBytes = new TextEncoder().encode(message);
  const msgBuf = new ArrayBuffer(msgBytes.byteLength);
  new Uint8Array(msgBuf).set(msgBytes);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBuf,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, msgBuf);
  return new Uint8Array(sig);
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
}

function encodeCanonicalPath(path: string): string {
  return path
    .split('/')
    .map((seg) => encodeRfc3986(seg))
    .join('/');
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8)
  };
}

/**
 * Generates an AWS SigV4 presigned PUT URL for Cloudflare R2 S3-compatible uploads
 * using pure Web Crypto (zero runtime dependencies).
 */
export async function presignR2PutUrl(
  config: R2PresignConfig,
  objectKey: string,
  contentType: string,
  now: Date = new Date()
): Promise<PresignedPutResult> {
  const expires = Math.max(60, Math.min(3600, config.expiresInSeconds ?? 900));
  const region = 'auto';
  const service = 's3';

  const baseEndpoint = (
    config.endpoint || `https://${config.accountId}.r2.cloudflarestorage.com`
  ).replace(/\/+$/, '');
  const endpointUrl = new URL(baseEndpoint);
  const host = endpointUrl.host;

  const cleanKey = objectKey.replace(/^\/+/, '');
  const canonicalUri = `/${encodeRfc3986(config.bucketName)}/${encodeCanonicalPath(cleanKey)}`;

  const { amzDate, dateStamp } = formatAmzDate(now);
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const credential = `${config.accessKeyId}/${credentialScope}`;

  const signedHeaders = 'content-type;host';
  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', credential],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', signedHeaders]
  ];
  queryParams.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `content-type:${contentType.trim()}\nhost:${host}\n`;
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD'
  ].join('\n');

  const hashedCanonical = await sha256Hex(canonicalRequest);
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    hashedCanonical
  ].join('\n');

  const enc = new TextEncoder();
  const kDate = await hmacSha256(enc.encode(`AWS4${config.secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const uploadUrl = `${endpointUrl.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  const expiresAt = new Date(now.getTime() + expires * 1000).toISOString();

  return {
    uploadUrl,
    headers: {
      'Content-Type': contentType.trim()
    },
    expiresAt
  };
}
