export interface MathliveFontsPluginOptions {
  /** Dev server URL mount path, e.g. '/mathlive/fonts' or '/assets/mathlive/fonts'. */
  mountPath: string;
  /** Output directory relative to Vite build.outDir, e.g. 'mathlive/fonts' or 'assets/mathlive/fonts'. */
  outSubDir: string;
  /** Optional Vite plugin name. */
  name?: string;
}

export function mathliveFontsPlugin(options: MathliveFontsPluginOptions): any;
