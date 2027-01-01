import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

import { parseCatalog } from './src/catalog.ts';
import { insertCatalog } from './src/catalogHtml.ts';

const siteFile = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Runs last, so nothing else reads text that came from the archive's authors.
function catalogPlugin(): Plugin {
  return {
    name: 'catalog',
    transformIndexHtml: {
      order: 'post',
      handler: (page) => insertCatalog(page, parseCatalog(readFileSync(siteFile('./catalog.json'), 'utf8')))
    }
  };
}

export default defineConfig({
  base: '/',
  plugins: [tailwindcss(), catalogPlugin()],
  build: {
    rollupOptions: {
      input: { main: siteFile('./index.html'), catalog: siteFile('./catalog.html') }
    }
  }
});
