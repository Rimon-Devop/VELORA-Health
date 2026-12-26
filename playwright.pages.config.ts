import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/** Runs the same tests against the browser edition. Prepare with `npm run build:pages`. */
const site = 'http://localhost:4398';

export default defineConfig({
  ...base,
  testDir: 'tests',
  testMatch: /(e2e|pages)\/.*\.spec\.ts/,
  // These need HTTP requests, cookies, response headers or staff accounts, which this edition lacks.
  grepInvert: /@hosted/,
  use: { ...base.use, baseURL: site },
  webServer: {
    command: 'node scripts/serve-pages.mjs',
    url: `${site}/VELORA-Health/`,
    reuseExistingServer: false,
  },
});
