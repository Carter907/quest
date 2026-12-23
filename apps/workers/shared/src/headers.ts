/**
 * Builds the strict Content-Security-Policy header for served graph responses.
 * Blocks framing by default unless explicit HTTPS embed_origins are configured.
 */
export function buildCSP(embedOrigins: string[] = []): string {
  const frameAncestors =
    embedOrigins.length > 0 ? `frame-ancestors ${embedOrigins.join(' ')}` : "frame-ancestors 'none'";

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: https:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    frameAncestors
  ].join('; ') + ';';
}

/** Attaches mandatory privacy and security headers to every Edge Router response. */
export function applySecurityHeaders(headers: Headers, embedOrigins: string[] = []): void {
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  headers.set('Content-Security-Policy', buildCSP(embedOrigins));
}

/**
 * Returns an identical generic 404 Not Found response for unknown, malformed,
 * suspended, or deleted graph_ids to prevent enumeration.
 */
export function genericNotFoundResponse(): Response {
  const headers = new Headers({
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  applySecurityHeaders(headers);
  return new Response('Not Found\n', { status: 404, headers });
}
