import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const api = 'http://localhost:3000';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: 'Credence Verify',
        short_name: 'Credence',
        start_url: '/verify',
        display: 'standalone',
        icons: [],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,wasm,gz}'],
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/(auth|documents|trust|proof|mock|bulk)/],
      },
    }),
  ],
  server: {
    proxy: {
      '/auth': api,
      '/documents': api,
      '/trust': api,
      '/proof': api,
      '/mock': api,
      '/bulk': api,
    },
  },
  // allowedHosts lets an HTTPS tunnel reach the preview server during testing only.
  preview: { allowedHosts: true },
});
