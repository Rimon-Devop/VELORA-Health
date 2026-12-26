// @ts-check
import { defineConfig, sessionDrivers } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || 'http://localhost:4321',
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file' },
  adapter: cloudflare({ prerenderEnvironment: 'node', imageService: 'passthrough' }),
  // Images are pre-optimised by scripts/build-images.mjs, so no runtime image service is needed.
  // Demo sessions live in PostgreSQL; Astro's own session store is not used.
  session: { driver: sessionDrivers.lruCache() },
  integrations: [react()],
  devToolbar: { enabled: false },
  // Inlined data: fonts would violate the font-src policy below.
  vite: { build: { assetsInlineLimit: 0 } },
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
