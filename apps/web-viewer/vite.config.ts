import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mathliveEntryDir = path.dirname(require.resolve('mathlive'));
const mathliveFontsSrc = fs.existsSync(path.join(mathliveEntryDir, 'fonts'))
  ? path.join(mathliveEntryDir, 'fonts')
  : path.resolve(mathliveEntryDir, '../fonts');
const devDataTarget = process.env.QST_DEV_DATA_URL || 'http://127.0.0.1:4173';

/**
 * Serves MathLive fonts during dev and copies them into dist/assets/mathlive/fonts
 * during production build so the Edge Router can serve them under /assets/*.
 */
function mathliveStaticFontsPlugin(): Plugin {
  let outDir = path.resolve(__dirname, 'dist');
  return {
    name: 'mathlive-static-fonts',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/assets/mathlive/fonts', (req, res, next) => {
        const rawUrl = (req.url || '/').split('?')[0];
        const fileName = path.basename(rawUrl);
        const fullPath = path.join(mathliveFontsSrc, fileName);
        if (fileName && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          if (fileName.endsWith('.woff2')) {
            res.setHeader('Content-Type', 'font/woff2');
          } else if (fileName.endsWith('.woff')) {
            res.setHeader('Content-Type', 'font/woff');
          }
          fs.createReadStream(fullPath).pipe(res);
          return;
        }
        next();
      });
    },
    closeBundle() {
      if (!fs.existsSync(mathliveFontsSrc)) return;
      const destDir = path.join(outDir, 'assets/mathlive/fonts');
      fs.mkdirSync(destDir, { recursive: true });
      for (const entry of fs.readdirSync(mathliveFontsSrc)) {
        const srcFile = path.join(mathliveFontsSrc, entry);
        if (fs.statSync(srcFile).isFile()) {
          fs.copyFileSync(srcFile, path.join(destDir, entry));
        }
      }
    }
  };
}

export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss(), mathliveStaticFontsPlugin()],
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
