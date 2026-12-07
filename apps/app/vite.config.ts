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
        // OCR assets (public/ocr, about 16 MB) are not precached: most visits never read a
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
