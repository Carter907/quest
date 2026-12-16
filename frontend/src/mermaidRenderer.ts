import type { ThemeMode } from './stores/types';

type MermaidModule = typeof import('mermaid')['default'];

let mermaidPromise: Promise<MermaidModule> | null = null;
let lastInitializedTheme: ThemeMode | null = null;
let renderCounter = 0;
let renderQueue: Promise<void> = Promise.resolve();

const MAX_CACHE_ENTRIES = 200;
const svgCache = new Map<string, string>();

function getMermaidModule(): Promise<MermaidModule> {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((m) => m.default);
  }
  return mermaidPromise;
}

function getThemeVariables(theme: ThemeMode): Record<string, string> {
  if (theme === 'light') {
    return {
      background: '#f4f4f5',
      primaryColor: '#ffffff',
      primaryTextColor: '#18181b',
      primaryBorderColor: '#a1a1aa',
      secondaryColor: '#e4e4e7',
      secondaryTextColor: '#18181b',
      secondaryBorderColor: '#a1a1aa',
      tertiaryColor: '#fafafa',
      tertiaryTextColor: '#27272a',
      tertiaryBorderColor: '#d4d4d8',
      lineColor: '#52525b',
      textColor: '#18181b',
      mainBkg: '#ffffff',
      nodeBorder: '#a1a1aa',
      clusterBkg: '#e4e4e7',
      clusterBorder: '#a1a1aa',
      edgeLabelBackground: '#f4f4f5',
      actorBkg: '#ffffff',
      actorBorder: '#a1a1aa',
      actorTextColor: '#18181b',
      actorLineColor: '#71717a',
      signalColor: '#27272a',
      signalTextColor: '#18181b',
      noteBkgColor: '#eff6ff',
      noteBorderColor: '#93c5fd',
      noteTextColor: '#1e3a8a',
      fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif'
    };
  }

  return {
    background: '#1f1f23',
    primaryColor: '#27272a',
    primaryTextColor: '#f4f4f5',
    primaryBorderColor: '#52525b',
    secondaryColor: '#2e2e33',
    secondaryTextColor: '#f4f4f5',
    secondaryBorderColor: '#52525b',
    tertiaryColor: '#18181b',
    tertiaryTextColor: '#d4d4d8',
    tertiaryBorderColor: '#3f3f46',
    lineColor: '#a1a1aa',
    textColor: '#f4f4f5',
    mainBkg: '#27272a',
    nodeBorder: '#52525b',
    clusterBkg: '#18181b',
    clusterBorder: '#3f3f46',
    edgeLabelBackground: '#1f1f23',
    actorBkg: '#27272a',
    actorBorder: '#52525b',
    actorTextColor: '#f4f4f5',
    actorLineColor: '#71717a',
    signalColor: '#d4d4d8',
    signalTextColor: '#f4f4f5',
    noteBkgColor: '#1e293b',
    noteBorderColor: '#60a5fa',
    noteTextColor: '#e2e8f0',
    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif'
  };
}

function setCachedSvg(key: string, svg: string): void {
  if (svgCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = svgCache.keys().next().value;
    if (oldestKey !== undefined) {
      svgCache.delete(oldestKey);
    }
  }
  svgCache.set(key, svg);
}

/**
 * Lazily loads Mermaid and renders a diagram definition to SVG using
 * theme-matched styling. Calls are serialized so global Mermaid config
 * never races across concurrent diagrams or theme switches.
 */
export function renderMermaidSvg(source: string, theme: ThemeMode): Promise<string> {
  const trimmed = source.trim();
  const cacheKey = `${theme}::${trimmed}`;
  const cached = svgCache.get(cacheKey);
  if (cached) {
    return Promise.resolve(cached);
  }

  const job = renderQueue.then(async () => {
    const cachedAgain = svgCache.get(cacheKey);
    if (cachedAgain) {
      return cachedAgain;
    }

    const mermaid = await getMermaidModule();

    if (lastInitializedTheme !== theme) {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        suppressErrorRendering: true,
        theme: 'base',
        themeVariables: getThemeVariables(theme),
        flowchart: { useMaxWidth: true, htmlLabels: true },
        sequence: { useMaxWidth: true }
      });
      lastInitializedTheme = theme;
    }

    const id = `qst-mmd-${++renderCounter}`;
    try {
      const { svg } = await mermaid.render(id, trimmed);
      setCachedSvg(cacheKey, svg);
      return svg;
    } finally {
      // Clean up any detached temporary element Mermaid may have appended to body on failure
      const stray = document.getElementById(`d${id}`);
      if (stray) {
        stray.remove();
      }
    }
  });

  // Keep the queue alive even if one diagram fails to parse
  renderQueue = job.then(
    () => undefined,
    () => undefined
  );

  return job;
}
