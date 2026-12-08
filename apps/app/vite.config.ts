/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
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
    }),
  ],
  // the analyser Worker (src/analyser.worker.ts) is bundled as an ES module
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
