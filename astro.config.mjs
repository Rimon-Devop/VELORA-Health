// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { devApi } from './scripts/dev-api.mjs';

/**
 * Astro builds static pages only. The API in src/worker.ts is bundled by Wrangler
 * and serves the same origin, so no Astro server adapter is involved.
 */
export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || 'http://localhost:4321',
  // Set for hosts that serve the site below a path, such as GitHub project pages.
  base: process.env.BASE_PATH || '/',
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file' },
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    plugins: [devApi()],
    // Inlined data: fonts would violate the font-src policy below.
    build: { assetsInlineLimit: 0 },
  },
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
    },
  },
});
