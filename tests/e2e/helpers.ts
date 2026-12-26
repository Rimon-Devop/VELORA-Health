import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

/** Fails a test on any uncaught error or console error the test did not announce. */
export const test = base.extend<{ allowConsole: RegExp | null; watchdog: void }>({
  allowConsole: [null, { option: true }],
  watchdog: [
    async ({ page, browserName, allowConsole }, use) => {
      const problems: string[] = [];
      const note = (text: string) => {
        // WebKit reports a request that ends because the page is left as an access control error.
        const left = browserName === 'webkit' && text.includes('due to access control checks');
        if (!left && !allowConsole?.test(text)) problems.push(text.slice(0, 300));
      };
      page.on('pageerror', (error) => note(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error') note(message.text());
      });
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function expectAccessible(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page: page as never })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const summary = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
  expect(summary, name).toEqual([]);
}
export async function expectNoOverflow(page: Page, name: string) {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
}

/** Goes to the review step with the first free time of a department. */
export async function selectFirstTime(page: Page, service: string) {
  await page.goto(`/book?service=${service}&step=3`);
  await page.locator('.time').first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Review your demo booking.' })).toBeVisible();
  await expect(page.getByLabel('Demo profile')).toBeVisible();
}
export async function book(page: Page, service = 'dental-care') {
  await selectFirstTime(page, service);
  await page.getByRole('button', { name: 'Confirm demo booking' }).click();
  await expect(page.getByRole('heading', { name: 'Demo appointment confirmed.' })).toBeVisible();
  return (await page.locator('.reference strong').textContent())!;
}
export const drawer = (page: Page) => page.getByRole('dialog');
