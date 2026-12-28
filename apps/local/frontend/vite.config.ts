import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// `quest serve` answers these, including while Vite serves the page.
const server = { target: 'http://127.0.0.1:4180', changeOrigin: true };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    fs: {
      allow: ['../../..']
    },
    proxy: {
      '/api': server,
      '/open': server
    }
  }
});
