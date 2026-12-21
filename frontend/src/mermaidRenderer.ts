import type { ThemeMode } from './stores/types';
import { readCssToken } from './themeTokens';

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
  const isLight = theme === 'light';
  const card = readCssToken('--color-card');
  const surface = readCssToken('--color-surface');
  const cardHover = readCssToken('--color-card-hover');
  const elevated = readCssToken('--color-elevated');
  const primary = readCssToken('--color-primary');
  const border = readCssToken('--color-border');
  const borderFocus = readCssToken('--color-border-focus');
  const main = readCssToken('--color-main');
  const body = readCssToken('--color-body');
  const muted = readCssToken('--color-muted');
  const dim = readCssToken('--color-dim');
  const accent = readCssToken('--color-accent');
  const accentSurface = readCssToken('--color-accent-surface');
  const accentInk = readCssToken('--color-accent-ink');
  const clusterBorder = readCssToken('--metro-cluster-border', borderFocus);
  const fontFamily = readCssToken(
    '--font-sans',
    '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, sans-serif'
  );

  const nodeFill = isLight ? surface : cardHover;
  const secondaryFill = isLight ? cardHover : elevated;
  const tertiaryFill = isLight ? primary : surface;
  const clusterFill = isLight ? cardHover : surface;

  return {
    background: card,
    primaryColor: nodeFill,
    primaryTextColor: main,
    primaryBorderColor: borderFocus,
    secondaryColor: secondaryFill,
    secondaryTextColor: main,
    secondaryBorderColor: borderFocus,
    tertiaryColor: tertiaryFill,
    tertiaryTextColor: body,
    tertiaryBorderColor: border,
    lineColor: muted,
    textColor: main,
    mainBkg: nodeFill,
    nodeBorder: borderFocus,
    clusterBkg: clusterFill,
    clusterBorder,
    edgeLabelBackground: card,
    actorBkg: nodeFill,
    actorBorder: borderFocus,
    actorTextColor: main,
    actorLineColor: dim,
    signalColor: body,
    signalTextColor: main,
    noteBkgColor: accentSurface,
    noteBorderColor: accent,
    noteTextColor: accentInk,
    fontFamily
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
