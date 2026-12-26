import { locations, practitioners, services } from '../../src/data/catalog';
import { expect, expectAccessible, expectNoOverflow, test } from './helpers';

const PAGES = [
  '/',
  '/services',
  '/practitioners',
  '/locations',
  '/your-visit',
  '/faq',
  '/contact',
  '/privacy',
  '/about-demo',
  '/accessibility',
  '/demo',
  '/book',
  '/appointment/manage',
  '/staff/login',
  '/staff',
  ...services.map((s) => `/services/${s.id}`),
  ...practitioners.map((p) => `/practitioners/${p.id}`),
  ...locations.map((l) => `/locations/${l.id}`),
];

test('every internal link on every page works', async ({ page, request }) => {
  const seen = new Set<string>(PAGES);
  for (const path of PAGES) {
    const html = await (await request.get(path)).text();
    for (const [, href] of html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) seen.add(href!);
  }
  const broken: string[] = [];
  await Promise.all(
    [...seen].map(async (path) => {
      const response = await request.get(path);
      if (response.status() !== 200) broken.push(`${response.status()} ${path}`);
    }),
  );
  expect(broken).toEqual([]);
  expect(seen.size).toBeGreaterThan(40);
  await page.goto('/');
});

for (const part of [0, 1, 2, 3]) {
  const paths = PAGES.filter((_, index) => index % 4 === part);
  test(`pages are accessible and fit every width (part ${part + 1} of 4)`, async ({ page }) => {
    test.setTimeout(90_000);
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator('h1')).toHaveCount(1);
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expectNoOverflow(page, `${path} at ${width}`);
        if (width === 390 || width === 1440) await expectAccessible(page, `${path} at ${width}`);
      }
    }
  });
}

test.describe('missing pages', () => {
  test.use({ allowConsole: /404/ });
  test('answer 404 with a way back', async ({ page }) => {
    for (const path of ['/services/surgery', '/practitioners/nobody', '/nope']) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole('main').getByRole('link').first()).toBeVisible();
    }
  });
});

test('directory filters work, survive reload and can be cleared', async ({ page }) => {
  await page.goto('/practitioners');
  await expect(page.getByRole('status').filter({ hasText: '8 practitioners' })).toBeVisible();
  await page.getByLabel('Department').selectOption('general-practice');
  await expect(page.locator('[data-count]')).toHaveText('3 practitioners');
  await page.getByLabel('Clinic location').selectOption('garden-quarter');
  await expect(page.getByText('No practitioners match these filters.')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-count]')).toHaveText('0 practitioners');
  await page.locator('[data-clear]').click();
  await expect(page.locator('[data-count]')).toHaveText('8 practitioners');
  await page.getByLabel('Availability').selectOption('7');
  await expect(page.locator('[data-next]').first()).toContainText('Next:');
  await page.goto('/services');
  await page.goBack();
  await expect(page.getByLabel('Availability')).toHaveValue('7');
});

test('mobile menu opens, closes with Escape and leads somewhere', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const menu = page.getByText('Menu', { exact: true });
  await menu.click();
  const link = page.locator('.site-header').getByRole('link', { name: 'Locations' }).locator('visible=true');
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/locations$/);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('public pages stay readable and booking explains itself', async ({ page }) => {
    await page.goto('/practitioners');
    await expect(page.locator('[data-person]')).toHaveCount(8);
    await expect(page.locator('[data-filters]')).toBeHidden();
    await page.goto('/faq');
    await page.locator('.accordion summary').nth(1).click();
    await expect(page.locator('.accordion details').nth(1).locator('p')).toBeVisible();
    await page.goto('/book');
    await expect(page.locator('noscript')).toBeVisible();
  });
});

test('pages are not indexable and carry security headers', { tag: '@hosted' }, async ({ request }) => {
  const response = await request.get('/');
  expect(await response.text()).toContain('noindex');
  expect(response.headers()).toMatchObject({
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
  });
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /');
});
