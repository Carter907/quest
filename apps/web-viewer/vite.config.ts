import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { mathliveFontsPlugin } from '@qst/ui/vite/mathliveFontsPlugin';

const devDataTarget = process.env.QST_DEV_DATA_URL || 'http://127.0.0.1:4173';

export default defineConfig({
  base: '/',
  plugins: [
    react(),
    tailwindcss(),
    mathliveFontsPlugin({
      name: 'mathlive-static-fonts',
      mountPath: '/assets/mathlive/fonts',
      outSubDir: 'assets/mathlive/fonts'
    })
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
});
