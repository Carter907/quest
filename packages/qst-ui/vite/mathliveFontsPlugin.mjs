import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

function resolveMathliveFontsDir() {
  const mathliveEntryDir = path.dirname(require.resolve('mathlive'));
  const direct = path.join(mathliveEntryDir, 'fonts');
  return fs.existsSync(direct) ? direct : path.resolve(mathliveEntryDir, '../fonts');
}

/**
 * Vite plugin that serves MathLive fonts during dev and copies them into
 * `<outDir>/<outSubDir>` during production build, resolving `mathlive` from
 * `@qst/ui` so apps work cleanly under pnpm strict node_modules isolation.
 */
export function mathliveFontsPlugin(options) {
  const { mountPath, outSubDir, name = 'qst-mathlive-fonts' } = options;
  const mathliveFontsSrc = resolveMathliveFontsDir();
  let outDir = '';

  return {
    name,
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use(mountPath, (req, res, next) => {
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
      if (!outDir || !fs.existsSync(mathliveFontsSrc)) return;
      const destDir = path.join(outDir, outSubDir);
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
