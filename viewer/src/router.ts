export type AppRoute =
  | {
      mode: 'graph';
      guideId?: string;
      startLine?: number;
      endLine?: number;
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

  let startLine: number | undefined;
  let endLine: number | undefined;
  let view: 'reader' | 'map' | undefined;
  if (search) {
    const params = new URLSearchParams(search);
    const rawView = (params.get('view') || '').trim().toLowerCase();
    if (rawView === 'map') {
      view = 'map';
    }
    const rawLines = (params.get('lines') || '').trim();
    if (rawLines) {
      const parts = rawLines.split('-');
      const s = parseInt(parts[0], 10);
      const e = parts.length > 1 ? parseInt(parts[1], 10) : s;
      if (!isNaN(s) && s >= 1) {
        startLine = s;
        endLine = !isNaN(e) && e >= s ? e : s;
      }
    }
  }

  return { mode: 'graph', guideId, startLine, endLine, ...(view ? { view } : {}) };
}

export function buildRouteUrl(route: AppRoute): string {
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

  if (route.guideId && route.startLine !== undefined && route.startLine >= 1) {
    const end = route.endLine !== undefined && route.endLine >= route.startLine ? route.endLine : route.startLine;
    const range = end > route.startLine ? `${route.startLine}-${end}` : `${route.startLine}`;
    params.set('lines', range);
  }
  if (route.view === 'map') {
    params.set('view', 'map');
  }

  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export function syncBrowserUrl(route: AppRoute, replace = false): void {
  if (typeof window === 'undefined' || !window.history) return;
  const target = buildRouteUrl(route);
  const current = window.location.pathname + window.location.search;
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
