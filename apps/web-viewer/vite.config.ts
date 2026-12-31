import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { mathliveFontsPlugin } from '@qst/ui/vite/mathliveFontsPlugin';

// The website made by `quest build` whose graph the dev server shows. It can be a path from the repository's root.
const devSite = path.resolve(import.meta.dirname, '../..', process.env.QST_DEV_SITE || 'public');

const contentTypes: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
};

/** Serves /data from the built website. A missing file is a 404, not the app's page. */
const builtData: Plugin = {
  name: 'built-data',
  apply: (_, env) => env.command === 'serve' && env.mode !== 'test',
  configureServer(server) {
    const root = path.join(devSite, 'data');
    if (!fs.existsSync(path.join(root, 'manifest.json'))) {
      server.config.logger.warn(`No graph in ${devSite}. Make one with "quest build <graph folder> --out ${devSite}".`);
    }
    server.middlewares.use('/data', (req, res) => {
      const notFound = () => {
        res.statusCode = 404;
        res.end('Not found');
      };
      let file: string;
      try {
        file = path.join(root, decodeURIComponent((req.url ?? '').split('?')[0]));
      } catch {
        return notFound(); // a damaged escape, such as %zz
      }
      if (!file.startsWith(root + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
        return notFound();
      }
      res.setHeader('Content-Type', contentTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      fs.createReadStream(file).pipe(res);
    });
  }
};

const exportOnly: Plugin = {
  name: 'export-only',
  generateBundle(_, bundle) {
    // Git keeps this file, so that quest can build before the viewer has been.
    this.emitFile({ type: 'asset', fileName: '.keep', source: '' });
    // Leave out the older copies of each font, which only old browsers need.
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
    builtData,
    mode === 'export' && exportOnly
  ],
  server: {
    fs: {
      allow: ['../..']
    }
  }
}));
