import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // While developing, /study/ is a library website served on this computer. See src/library.ts.
    proxy: {
      '/study/': { target: 'http://localhost:8000', rewrite: (path) => path.slice('/study'.length) }
    }
  }
});
