import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { mathliveFontsPlugin } from '@qst/ui/vite/mathliveFontsPlugin';

const target = 'http://127.0.0.1:4180';

// `quest serve` answers these, including while Vite serves the page.
const server: ProxyOptions = {
  target,
  changeOrigin: true,
  configure: (proxy) => {
    proxy.on('proxyReq', (forwarded, req) => {
      // It only trusts its own pages, so vouch for the ones served here and no others.
      if (req.headers.origin === `http://${req.headers.host}`) {
        forwarded.setHeader('Origin', target);
      }
    });
  }
};

export default defineConfig({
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
      allow: ['../../..']
    },
    proxy: {
      '/api': server,
      '/open': server
    }
  }
});
