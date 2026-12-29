import { formatRanges, parseLinesParam, type LineRange } from '../segments';

export type AppRoute =
  | {
      mode: 'welcome';
    }
  | {
      mode: 'graph';
      guideId?: string;
      lines?: readonly LineRange[];
      view?: 'reader' | 'map';
    }
  | {
      mode: 'quizzes';
      quizId?: string;
    }
  | {
      mode: 'curriculums';
      curriculumId?: string;
      unitId?: string;
    };

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Reads an address inside the graph, without the base path. */
export function parseRoute(pathname: string, search: string): AppRoute {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';

  if (cleanPath === '/quizzes') {
    return { mode: 'quizzes' };
  }
  if (cleanPath.startsWith('/quizzes/')) {
    const encoded = cleanPath.slice('/quizzes/'.length);
    const quizId = safeDecode(encoded);
    return quizId ? { mode: 'quizzes', quizId } : { mode: 'quizzes' };
  }

  if (cleanPath === '/curriculums') {
    return { mode: 'curriculums' };
  }
  if (cleanPath.startsWith('/curriculums/')) {
    const encoded = cleanPath.slice('/curriculums/'.length);
    const curriculumId = safeDecode(encoded);
    let unitId: string | undefined;
    if (search) {
      const params = new URLSearchParams(search);
      const rawUnit = (params.get('unit') || '').trim();
      if (rawUnit) {
        unitId = rawUnit;
      }
    }
    return curriculumId
      ? { mode: 'curriculums', curriculumId, ...(unitId ? { unitId } : {}) }
      : { mode: 'curriculums' };
  }

  let guideId: string | undefined;
  if (cleanPath.startsWith('/guide/')) {
    const encoded = cleanPath.slice('/guide/'.length);
    const decoded = safeDecode(encoded);
    if (decoded) {
      guideId = decoded;
    }
  }

  let lines: LineRange[] = [];
  let view: 'reader' | 'map' | undefined;
  if (search) {
    const params = new URLSearchParams(search);
    const rawView = (params.get('view') || '').trim().toLowerCase();
    if (rawView === 'map') {
      view = 'map';
    }
    lines = parseLinesParam(params.get('lines') || '');
  }

  if (cleanPath === '/' && !view) {
    return { mode: 'welcome' };
  }

  return { mode: 'graph', guideId, ...(lines.length > 0 ? { lines } : {}), ...(view ? { view } : {}) };
}

export function buildRouteUrl(route: AppRoute): string {
  if (route.mode === 'welcome') {
    return '/';
  }

  if (route.mode === 'quizzes') {
    if (route.quizId) {
      return `/quizzes/${encodeURIComponent(route.quizId)}`;
    }
    return '/quizzes';
  }

  if (route.mode === 'curriculums') {
    if (!route.curriculumId) {
      return '/curriculums';
    }
    const base = `/curriculums/${encodeURIComponent(route.curriculumId)}`;
    if (route.unitId) {
      const params = new URLSearchParams();
      params.set('unit', route.unitId);
      return `${base}?${params.toString()}`;
    }
    return base;
  }

  const base = route.guideId ? `/guide/${encodeURIComponent(route.guideId)}` : '/';
  const params = new URLSearchParams();

  if (route.guideId && route.lines && route.lines.length > 0) {
    params.set('lines', formatRanges(route.lines, ','));
  }
  if (route.view === 'map') {
    params.set('view', 'map');
  }

  // Commas are legal in a query string; keep `lines=4-8,12` readable
  const qs = params.toString().replace(/%2C/g, ',');
  return qs ? `${base}?${qs}` : base;
}

/**
 * Reads the browser's address inside the graph. If `basePath` ends in `#`, that is the part after the `#`. Returns null
 * if that part names a place on the page instead, as a `#heading` link does.
 */
export function readBrowserRoute(basePath: string): AppRoute | null {
  const { pathname, search, hash } = window.location;
  if (!basePath.endsWith('#')) return parseRoute(stripBasePath(pathname, basePath), search);
  if (!/^(#[/?]|#?$)/.test(hash)) return null;
  const [path, query = ''] = hash.slice(1).split('?', 2);
  return parseRoute(path, query);
}

/** Removes the address that the graph lives under. */
export function stripBasePath(pathname: string, basePath: string): string {
  return pathname.startsWith(basePath) ? pathname.slice(basePath.length) || '/' : pathname;
}

/** Puts an address from `buildRouteUrl` under the one that the graph lives at. */
export function addBasePath(url: string, basePath: string): string {
  if (!basePath) return url;
  if (url === '/') return basePath.replace(/#$/, '');
  return basePath + url.replace(/^\/(?=\?)/, '');
}

export function syncBrowserUrl(route: AppRoute, replace = false, basePath = ''): void {
  if (typeof window === 'undefined' || !window.history) return;
  const target = addBasePath(buildRouteUrl(route), basePath);
  const { pathname, search, hash } = window.location;
  const current = pathname + search + (basePath.endsWith('#') ? hash : '');
  if (target === current) return;
  try {
    if (replace) {
      window.history.replaceState(null, '', target);
    } else {
      window.history.pushState(null, '', target);
    }
  } catch {
    // ignore history errors in sandboxed/file origins
  }
}
