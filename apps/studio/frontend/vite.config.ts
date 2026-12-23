import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { mathliveFontsPlugin } from '@qst/ui/vite/mathliveFontsPlugin';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    mathliveFontsPlugin({
      name: 'mathlive-offline-fonts',
      mountPath: '/mathlive/fonts',
      outSubDir: 'mathlive/fonts'
    })
  ],
  server: {
    fs: {
      allow: ['../../..']
    }
  }
});
