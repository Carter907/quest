/**
 * Reads a resolved CSS custom property from `:root` at runtime.
 * Used by third-party renderers (e.g. Mermaid) that parse color strings in JS
 * and cannot evaluate CSS `var(...)` expressions directly.
 */
export function readCssToken(name: string, fallback = ''): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}
