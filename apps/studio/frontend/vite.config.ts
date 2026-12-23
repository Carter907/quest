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

/**
 * Serves MathLive fonts during dev and copies them into dist/mathlive/fonts
 * during production build so the Wails app stays 100% offline.
 */
function mathliveOfflineFontsPlugin(): Plugin {
  let outDir = path.resolve(__dirname, 'dist');
  return {
    name: 'mathlive-offline-fonts',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/mathlive/fonts', (req, res, next) => {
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
      const destDir = path.join(outDir, 'mathlive/fonts');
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
  plugins: [react(), tailwindcss(), mathliveOfflineFontsPlugin()],
  server: {
    fs: {
      allow: ['../../..']
    }
  }
});
