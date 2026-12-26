import { book, drawer, expect, expectAccessible, expectNoOverflow, selectFirstTime, test } from './helpers';

test('a booking is stored, checked in by staff and seen by the visitor', async ({ page }) => {
  const reference = await book(page);
  await page.reload(); // read back from the database
  await expect(page.locator('.reference strong')).toHaveText(reference);
  await expect(page.getByText('Confirmation preview')).toBeVisible();
  await expectAccessible(page, 'confirmation');

  await page.locator('.confirmation').getByRole('link', { name: 'Open staff simulation' }).click();
  await expect(page.getByText(`Your latest booking, ${reference}`)).toBeVisible();
  await page.getByRole('button', { name: 'Open it' }).click();
  await drawer(page).getByRole('button', { name: 'Check in' }).click();
  await expect(drawer(page).getByText('Status changed to checked in.')).toBeVisible();
  await expectAccessible(page, 'appointment drawer');
  await drawer(page).getByRole('button', { name: 'Mark completed' }).click();
  await expect(drawer(page).locator('.status').first()).toHaveText('Completed');

  await page.goto(`/appointment/manage#${reference}`);
  await expect(page.locator('.manage-title .status')).toHaveText('Completed');
  await expect(page.getByText('can no longer be changed')).toBeVisible();
});

test('a booking can be made with the keyboard alone', async ({ page }) => {
  await page.goto('/book');
  const press = async (key: string, times = 1) => {
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  const tabTo = async (match: () => Promise<boolean>) => {
    for (let i = 0; i < 60; i++) {
      await press('Tab');
      if (await match()) return;
    }
    throw new Error('not reachable with Tab');
  };
  const focused = (selector: string) => () =>
    page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector);
  const continueFocused = () =>
    page.evaluate(() => /Continue|Confirm/.test(document.activeElement?.textContent ?? ''));

  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  await press('Enter');
  await tabTo(focused('input[name=service]'));
  await press('Space');
  await press('ArrowDown');
  await tabTo(continueFocused);
  await press('Enter');
  await expect(page.getByRole('heading', { name: 'Where would you like to visit?' })).toBeFocused();
  await tabTo(continueFocused);
  await press('Enter');
  await expect(page.getByRole('heading', { name: 'Choose a date and time.' })).toBeFocused();
  await expect(page.locator('.time').first()).toBeVisible();
  await tabTo(focused('.time input'));
  await press('Space');
  await tabTo(continueFocused);
  await press('Enter');
  await expect(page.getByRole('heading', { name: 'Review your demo booking.' })).toBeFocused();
  await expect(page.getByLabel('Demo profile')).toBeVisible();
  await tabTo(continueFocused);
  await press('Enter');
  await expect(page.getByRole('heading', { name: 'Demo appointment confirmed.' })).toBeFocused();
});

test('each step validates, keeps choices and supports the back button', async ({ page }) => {
  await page.goto('/book');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose a service to continue.');
  await page.getByText('Preventive Health', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expectAccessible(page, 'step 2');
  await page.getByText('Dr. Noah Bennett').first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.time').first()).toBeVisible();
  await expectAccessible(page, 'step 3');
  await expectNoOverflow(page, 'step 3');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose a time to continue.');
  await page.locator('.time').first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Demo profile')).toBeVisible();
  await expectAccessible(page, 'step 4');
  await page.reload();
  await expect(page.getByLabel('Demo profile')).toBeVisible();
  await expect(page.locator('.booking-summary')).toContainText('Dr. Noah Bennett');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Choose a date and time.' })).toBeVisible();
  await expect(page.locator('.time input:checked')).toHaveCount(1);
});

test.describe('problems', () => {
  test.use({ allowConsole: /status of (401|404|409|503)|ERR_FAILED/ });

  test('losing a time to another tab leads to fresh times', async ({ page, context }) => {
    await selectFirstTime(page, 'dental-care');
    const other = await context.newPage();
    await book(other); // same workspace, same first time
    await page.getByRole('button', { name: 'Confirm demo booking' }).click();
    await expect(page.getByRole('alert')).toContainText('This time has just become unavailable');
    const next = (await page.locator('.time strong').first().textContent())!;
    await page.locator('.time').first().click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Confirm demo booking' }).click();
    await expect(page.getByRole('heading', { name: 'Demo appointment confirmed.' })).toBeVisible();
    await expect(page.locator('.confirmation')).toContainText(`, ${next} (`);
  });

  test('a lost response can be retried without a second booking', { tag: '@hosted' }, async ({ page }) => {
    await selectFirstTime(page, 'dental-care');
    // The server stores the booking, but the answer never arrives.
    await page.route(
      '**/api/appointments',
      async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        await route.fetch();
        await route.abort();
      },
      { times: 1 },
    );
    const confirm = page.getByRole('button', { name: 'Confirm demo booking' });
    await confirm.click();
    await expect(page.getByRole('alert')).toContainText('cannot create a second booking');
    await confirm.click();
    await expect(page.getByRole('heading', { name: 'Demo appointment confirmed.' })).toBeVisible();
    await page.goto('/appointment/manage');
    await expect(page.locator('.appointment-list li')).toHaveCount(1);
  });

  test('an unavailable backend never looks like a booking', { tag: '@hosted' }, async ({ page }) => {
    await selectFirstTime(page, 'dental-care');
    await page.route('**/api/appointments', (route) =>
      route.fulfill({ status: 503, json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } } }),
    );
    await page.getByRole('button', { name: 'Confirm demo booking' }).click();
    await expect(page.getByRole('alert')).toContainText('No appointment has been created');
    await expect(page.locator('.booking-summary')).toContainText('Dental Care');
  });

  test('an expired session offers a new demo', { tag: '@hosted' }, async ({ page, context }) => {
    await selectFirstTime(page, 'dental-care');
    await context.clearCookies();
    await page.getByRole('button', { name: 'Confirm demo booking' }).click();
    await expect(page.getByRole('heading', { name: 'Your demo session has expired.' })).toBeVisible();
    await page.getByRole('button', { name: 'Start a new demo' }).click();
    await expect(page.locator('.time').first()).toBeVisible();
  });

  test('another browser cannot open the booking', async ({ page, browser }) => {
    const reference = await book(page);
    const stranger = await (await browser.newContext()).newPage();
    await stranger.goto('/demo');
    await stranger.getByRole('button', { name: 'Start the demo' }).click();
    await expect(stranger.getByText('Your workspace is ready.')).toBeVisible();
    await stranger.goto(`/appointment/manage#${reference}`);
    await expect(stranger.getByRole('alert')).toContainText('could not be found in your workspace');
    await stranger.context().close();
  });
});

test('a visitor can move and cancel an appointment', async ({ page }) => {
  const reference = await book(page);
  await page.goto(`/appointment/manage#${reference}`);
  const before = await page.locator('.facts').textContent();
  await page.getByRole('button', { name: 'Choose a new time' }).click();
  await page.locator('.time').nth(2).click();
  await page.getByRole('button', { name: /^Move to/ }).click();
  await expect(page.getByText('Your demo appointment has a new time.')).toBeVisible();
  await expect(page.locator('.facts')).not.toHaveText(before!);
  await expect(page.locator('.timeline li')).toHaveCount(2);

  const cancel = page.getByRole('button', { name: 'Cancel demo appointment' });
  await cancel.click();
  await page.keyboard.press('Escape');
  await expect(drawer(page)).toBeHidden();
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expectAccessible(page, 'cancel dialog');
  await drawer(page).getByRole('button', { name: 'Cancel demo appointment' }).click();
  await expect(page.getByText('Demo appointment cancelled.')).toBeVisible();
  await expect(page.locator('.manage-title .status')).toHaveText('Cancelled');
});

test('the waiting list offers a cancelled time', async ({ page }) => {
  const reference = await book(page);
  await page.goto('/book?service=dental-care&step=3');
  await page.getByText('No time that suits you?').click();
  await page.getByLabel('Demo profile').selectOption({ index: 4 });
  await page.getByRole('button', { name: 'Join the waiting list' }).click();
  await expect(page.getByText('Added to the demo waiting list.')).toBeVisible();
  await page.goto(`/appointment/manage#${reference}`);
  await page.getByRole('button', { name: 'Cancel demo appointment' }).click();
  await drawer(page).getByRole('button', { name: 'Cancel demo appointment' }).click();
  await expect(page.getByText('Demo appointment cancelled.')).toBeVisible();
  await page.getByRole('link', { name: 'All demo appointments' }).click();
  await page.getByRole('link', { name: 'Book this time' }).click();
  await expect(page.getByLabel('Demo profile')).toBeVisible();
});

test('a time picked on a profile page goes straight to review', async ({ page }) => {
  await page.goto('/practitioners/marcus-reed');
  await page.getByRole('button', { name: 'Check available times' }).click();
  await page.locator('.slot-links a').first().click();
  await expect(page.getByRole('heading', { name: 'Review your demo booking.' })).toBeVisible();
  await expect(page.locator('.booking-summary')).toContainText('Dr. Marcus Reed');
});

test('the waiting list appears only after the times', { tag: '@hosted' }, async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/availability?*', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/book?service=dental-care&step=3');
  await expect(page.getByText('Loading available times…')).toBeVisible();
  await expect(page.getByText('No time that suits you?')).toHaveCount(0);
  answer();
  await expect(page.locator('.time').first()).toBeVisible();
  await expect(page.getByText('No time that suits you?')).toBeVisible();
});
