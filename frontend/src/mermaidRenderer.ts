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
      background: '#efeae0',
      primaryColor: '#fcfaf5',
      primaryTextColor: '#1e1b18',
      primaryBorderColor: '#b0a695',
      secondaryColor: '#e6dfd2',
      secondaryTextColor: '#1e1b18',
      secondaryBorderColor: '#b0a695',
      tertiaryColor: '#f6f2ea',
      tertiaryTextColor: '#332e28',
      tertiaryBorderColor: '#ddd6c7',
      lineColor: '#60584e',
      textColor: '#1e1b18',
      mainBkg: '#fcfaf5',
      nodeBorder: '#b0a695',
      clusterBkg: '#e6dfd2',
      clusterBorder: '#b0a695',
      edgeLabelBackground: '#efeae0',
      actorBkg: '#fcfaf5',
      actorBorder: '#b0a695',
      actorTextColor: '#1e1b18',
      actorLineColor: '#7a7165',
      signalColor: '#332e28',
      signalTextColor: '#1e1b18',
      noteBkgColor: '#e5efe9',
      noteBorderColor: '#1f6b50',
      noteTextColor: '#16523d',
      fontFamily: '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, sans-serif'
    };
  }

  return {
    background: '#1f1d1a',
    primaryColor: '#272420',
    primaryTextColor: '#f0ebe1',
    primaryBorderColor: '#504940',
    secondaryColor: '#302c27',
    secondaryTextColor: '#f0ebe1',
    secondaryBorderColor: '#504940',
    tertiaryColor: '#181614',
    tertiaryTextColor: '#d6cfc2',
    tertiaryBorderColor: '#2d2924',
    lineColor: '#a8a093',
    textColor: '#f0ebe1',
    mainBkg: '#272420',
    nodeBorder: '#504940',
    clusterBkg: '#181614',
    clusterBorder: '#3a352e',
    edgeLabelBackground: '#1f1d1a',
    actorBkg: '#272420',
    actorBorder: '#504940',
    actorTextColor: '#f0ebe1',
    actorLineColor: '#7d766b',
    signalColor: '#d6cfc2',
    signalTextColor: '#f0ebe1',
    noteBkgColor: '#1c2924',
    noteBorderColor: '#6fb396',
    noteTextColor: '#d9eee4',
    fontFamily: '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, sans-serif'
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
