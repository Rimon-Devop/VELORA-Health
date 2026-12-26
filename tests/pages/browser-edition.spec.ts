import { book, expect, expectAccessible, test } from '../e2e/helpers';

test('bookings are still there after the database restarts', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Stopping a service worker needs the Chromium debugger');
  const reference = await book(page);
  const debug = await context.newCDPSession(page);
  await debug.send('ServiceWorker.enable');
  await debug.send('ServiceWorker.stopAllWorkers');
  await page.goto(`/appointment/manage#${reference}`);
  await expect(page.locator('.manage-title .status')).toHaveText('Confirmed');
});

test('a damaged database is replaced by a new one', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Stopping a service worker needs the Chromium debugger');
  await book(page);
  const debug = await context.newCDPSession(page);
  await debug.send('ServiceWorker.enable');
  await debug.send('ServiceWorker.stopAllWorkers');
  const damaged = await page.evaluate(async () => {
    const wait = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const stored = (await indexedDB.databases()).find(({ name }) => name?.includes('velora-'))!;
    const database = await wait(indexedDB.open(stored.name!));
    const store = database.transaction('FILE_DATA', 'readwrite').objectStore('FILE_DATA');
    const keys = (await wait(store.getAllKeys())).filter((key) => String(key).endsWith('pg_control'));
    for (const key of keys) {
      const file = await wait(store.get(key));
      await wait(store.put({ ...file, contents: new Uint8Array(file.contents.length) }, key));
    }
    database.close();
    return keys.length;
  });
  expect(damaged).toBe(1);
  await page.goto('/book?service=dental-care&step=3');
  await expect(page.locator('.time').first()).toBeVisible();
  await page.goto('/appointment/manage');
  await expect(page.locator('.appointment-list li')).toHaveCount(0);
});

test.describe('without the database files', () => {
  test.use({ allowConsole: /ERR_FAILED|status of 503|could not answer/ });
  test('no times are invented, and trying again works', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets a test block service worker downloads');
    await context.route('**/database/*.gz', (route) => route.abort());
    await page.goto('/book?service=dental-care&step=3');
    await expect(page.getByRole('alert')).toContainText('could not start in this browser');
    await expect(page.locator('.time')).toHaveCount(0);
    await context.unroute('**/database/*.gz');
    await page.getByRole('button', { name: 'Refresh available times' }).click();
    await expect(page.locator('.time').first()).toBeVisible();
  });
});

test('information pages do not download the database', async ({ page, context }) => {
  const downloads: string[] = [];
  context.on('request', (request) => {
    if (request.url().includes('/database')) downloads.push(request.url());
  });
  for (const path of ['/', '/services', '/practitioners', '/privacy']) {
    await page.goto(path, { waitUntil: 'networkidle' });
  }
  expect(downloads).toEqual([]);
});

test('privacy and staff pages describe this edition', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByText('All of it stays in this browser.')).toBeVisible();
  await expectAccessible(page, 'privacy');
  await page.goto('/staff/login');
  await expect(page.locator('[data-no-login]')).toBeVisible();
  await expect(page.locator('input')).toHaveCount(0);
});
