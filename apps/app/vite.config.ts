/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { contentType, ocrAssets } from './scripts/ocr-assets.ts';

const appDir = fileURLToPath(new URL('.', import.meta.url));

/**
 * Self-hosted OCR (T1): serves tesseract.js's worker, wasm core and language data at /ocr/
 * in dev and writes them to dist/ocr/ in the build, straight from node_modules. Nothing is
 * copied into the source tree, and nothing is fetched from a CDN.
 */
const ocr = (): Plugin => ({
  name: 'molbhav-ocr-assets',
  configureServer(server) {
    const files = new Map(ocrAssets(appDir).map((a) => [`/ocr/${a.to}`, a]));
    server.middlewares.use((req, res, next) => {
      const a = files.get((req.url ?? '').split('?')[0] ?? '');
      if (!a) return next();
      res.setHeader('Content-Type', contentType(a.to));
      res.end(readFileSync(a.from));
    });
  },
  generateBundle() {
    for (const a of ocrAssets(appDir))
      this.emitFile({ type: 'asset', fileName: `ocr/${a.to}`, source: readFileSync(a.from) });
  },
});

export default defineConfig({
  plugins: [
    react(),
    ocr(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icon.svg'],
      // Offline core flow (setup, ladder, paste, analyse, playbook, draft): the page, every
      // bundled script and style (the analyser Worker included), the icon and the manifest are
      // precached. OCR files under /ocr/ (engine, wasm, language data) are large and only needed
      // for a screenshot: they are fetched on first use and cached then, never precached.
      workbox: {
        globPatterns: ['**/*.{js,css,html}'],
        globIgnores: ['ocr/**'],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/ocr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'molbhav-ocr', expiration: { maxEntries: 20 } },
          },
        ],
      },
      manifest: {
        name: 'MolBhav',
        short_name: 'MolBhav',
        description: 'Price-talk prep for Indian freelancers. Your deals stay on this device.',
        theme_color: '#0F0D0E',
        background_color: '#0F0D0E',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // OCR assets (dist/ocr, about 16 MB) are not precached: most visits never read a
        // screenshot. They are cached on first use instead, so OCR then works offline.
        globIgnores: ['ocr/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/ocr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'ocr-assets', expiration: { maxEntries: 12 } },
          },
        ],
      },
    }),
  ],
  // the analyser Worker (src/analyser.worker.ts) is bundled as an ES module
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
