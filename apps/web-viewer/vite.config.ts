import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { mathliveFontsPlugin } from '@qst/ui/vite/mathliveFontsPlugin';

const devDataTarget = process.env.QST_DEV_DATA_URL || 'http://127.0.0.1:4173';

/** Leaves out the older copies of each font, which only old browsers need. */
const woff2Only: Plugin = {
  name: 'woff2-only',
  generateBundle(_, bundle) {
    for (const name of Object.keys(bundle)) {
      if (/\.(woff|ttf)$/.test(name)) delete bundle[name];
    }
  }
};

// The "export" mode builds the viewer for websites that can sit in any folder of any host.
export default defineConfig(({ mode }) => ({
  base: mode === 'export' ? './' : '/',
  build: { outDir: mode === 'export' ? 'dist-export' : 'dist' },
  plugins: [
    react(),
    tailwindcss(),
    mathliveFontsPlugin({
      name: 'mathlive-static-fonts',
      mountPath: '/assets/mathlive/fonts',
      outSubDir: 'assets/mathlive/fonts'
    }),
    mode === 'export' && woff2Only
  ],
  server: {
    fs: {
      allow: ['../..']
    },
    proxy: {
      '/data': {
        target: devDataTarget,
        changeOrigin: true
      }
    }
  }
}));
