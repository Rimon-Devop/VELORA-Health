import { defineConfig, devices } from '@playwright/test';

/**
 * Runs against the built site in the Workers runtime (`wrangler dev`) with a real
 * PostgreSQL. Prepare once with `npm run db:start && npm run setup && npm run build`.
 */
const baseURL = 'http://localhost:4399';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: process.env.CI ? 2 : 4,
  reporter: [['list']],
  use: { baseURL, reducedMotion: 'reduce', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 950 } } },
    {
      name: 'mobile',
      testMatch: /journey|staff/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    // Needs `npx playwright install firefox webkit`. Continuous integration runs these.
    ...(process.env.OTHER_BROWSERS
      ? [
          { name: 'firefox', testMatch: /journey|staff/, use: { ...devices['Desktop Firefox'] } },
          { name: 'webkit', testMatch: /journey|staff/, use: { ...devices['Desktop Safari'] } },
        ]
      : []),
  ],
  webServer: {
    command: 'npx wrangler dev --port 4399',
    url: `${baseURL}/api/health`,
    // A server that was running during a rebuild serves stale pages, so always start a new one.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
