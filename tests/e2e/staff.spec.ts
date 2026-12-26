import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import type { Page } from '@playwright/test';
import { book, drawer, expect, expectAccessible, expectNoOverflow, test } from './helpers';

const users = JSON.parse(parseEnv(readFileSync('.dev.vars', 'utf8')).LOCAL_STAFF_USERS!) as {
  email: string;
  password: string;
}[];
async function signIn(page: Page, role: string) {
  const user = users.find((u) => u.email.startsWith(role))!;
  await page.goto('/staff/login');
  await page.getByLabel('Work email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(`Local ${role}`)).toBeVisible();
}
async function startSimulation(page: Page) {
  await page.goto('/staff');
  await page.getByRole('button', { name: 'Start staff simulation' }).click();
  await expect(page.getByText('Fictional workspace', { exact: true })).toBeVisible();
}

test('every staff screen is accessible and fits its width', async ({ page }) => {
  test.setTimeout(120_000); // Nine complete axe scans, slow in Firefox on shared runners.
  await startSimulation(page);
  const screens = {
    '/staff': '.report',
    '/staff/calendar': '.cal-grid, .agenda',
    '/staff/calendar?view=day': '.cal-grid, .agenda',
    '/staff/calendar?view=agenda': '.agenda',
    '/staff/appointments': '.records',
    '/staff/availability': '.shifts',
    '/staff/contacts': '.records',
    '/staff/activity': '.previews',
    '/staff/settings': '.facts',
  };
  for (const [path, ready] of Object.entries(screens)) {
    await page.goto(path);
    await expect(page.locator(ready).first()).toBeVisible();
    await expect(page.locator('.loading')).toHaveCount(0);
    await expectAccessible(page, path);
    await expectNoOverflow(page, path);
  }
});

test('the calendar opens an appointment and returns focus on close', async ({ page }) => {
  await startSimulation(page);
  await page.goto('/staff/calendar');
  const event = page.locator('.cal-event, .agenda li button').first();
  await event.focus();
  await page.keyboard.press('Enter');
  await expect(drawer(page).getByText('History')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(event).toBeFocused();
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.getByLabel('Practitioner', { exact: true }).selectOption('marcus-reed');
  await expect(page).toHaveURL(/practitioner=marcus-reed/);
  await page.reload();
  await expect(page.getByLabel('Practitioner', { exact: true })).toHaveValue('marcus-reed');
});

test('staff can reschedule and cancel from the queue', async ({ page }) => {
  const reference = await book(page);
  await page.goto('/staff/appointments');
  await page.getByLabel('Reference or contact').fill(reference);
  await expect(page.getByText('1 appointment', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: reference }).click();
  await drawer(page).getByRole('button', { name: 'Reschedule' }).click();
  await drawer(page).locator('.time').nth(3).click();
  await drawer(page)
    .getByRole('button', { name: /^Move to/ })
    .click();
  await expect(drawer(page).getByText('The appointment has a new time.')).toBeVisible();
  await drawer(page).getByRole('button', { name: 'Cancel appointment' }).click();
  await drawer(page).getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(drawer(page).getByText('Status changed to cancelled.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByLabel('Reference or contact').fill('nothing like this');
  await expect(page.getByText('No appointments match these filters.')).toBeVisible();
  await page.locator('.empty').getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.records')).toBeVisible();
});

test('two quick changes in a row both use the current version', async ({ page }) => {
  const reference = await book(page);
  await page.goto('/staff/appointments');
  // Slow reads leave time to press the next button before the new version is known.
  await page.route('**/api/staff/appointments/*-*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  await page.getByLabel('Reference or contact').fill(reference);
  await page.getByRole('button', { name: reference }).click();
  await drawer(page).getByRole('button', { name: 'Reschedule' }).click();
  await drawer(page).locator('.time').nth(3).click();
  await drawer(page)
    .getByRole('button', { name: /^Move to/ })
    .click();
  await drawer(page).getByRole('button', { name: 'Check in' }).click();
  await expect(drawer(page).getByText('Status changed to checked in.')).toBeVisible();
});

test('blocking a time and withdrawing a shift change what visitors can book', async ({ page }) => {
  await startSimulation(page);
  await page.goto('/staff/availability?practitioner=marcus-reed');
  const slot = page.getByRole('button', { name: /block this time/ }).first();
  const time = (await slot.locator('strong').textContent())!;
  await slot.click();
  await expect(page.getByText(/is now blocked/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: new RegExp(`${time} Blocked.*reopen this time`) }).first(),
  ).toBeVisible();

  const shifts = page.locator('.shifts > li');
  const count = await shifts.count();
  await page.getByRole('button', { name: 'Withdraw shift' }).last().click();
  const live = await drawer(page).getByText('This shift has live bookings').isVisible();
  if (live) {
    await drawer(page).getByRole('button', { name: 'Keep the shift' }).click();
  } else {
    await drawer(page).getByRole('button', { name: 'Withdraw shift' }).click();
    await expect(shifts).toHaveCount(count - 1);
  }
});

test('a new shift appears in the week it belongs to', async ({ page }) => {
  await startSimulation(page);
  await page.goto('/staff/availability?practitioner=marcus-reed');
  const date = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10); // beyond the fixtures
  await page.getByLabel('Date').fill(date);
  await page.getByLabel('End').selectOption('09:00');
  await page.getByRole('button', { name: 'Add shift' }).click();
  await expect(page.getByRole('alert')).toContainText('later than the start');
  await page.getByLabel('End').selectOption('10:00');
  await page.getByRole('button', { name: 'Add shift' }).click();
  await expect(page.locator('.shifts > li')).toHaveCount(1);
  await expect(page.locator('.slots li')).toHaveCount(2);
});

test('a failing preview can be retried by hand', async ({ page }) => {
  await startSimulation(page);
  await page.goto('/staff/activity');
  await page.getByRole('button', { name: 'Process due previews' }).click();
  await expect(page.getByText(/processed: \d+ previewed, 1 failed/)).toBeVisible();
  await page.getByLabel('State').selectOption('retry_scheduled');
  await expect(page.locator('.previews > li')).toHaveCount(1);
  // The fixture fails three times. Two attempts are left before it needs a full restart.
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Retry now' }).click();
    await expect(page.getByText('put back in the queue and processed')).toBeVisible();
  }
  await page.getByLabel('State').selectOption('failed');
  await page.getByRole('button', { name: 'Retry now' }).click();
  await expect(page.getByText('No previews in this state.')).toBeVisible();
  await page.getByLabel('State').selectOption('previewed');
  await page.getByText('Read the preview').first().click();
  await expect(page.locator('.letter').first()).toContainText('No message was sent');
});

test('reset replaces the workspace after confirmation', async ({ page }) => {
  const reference = await book(page);
  await page.goto('/staff/settings');
  await page.getByRole('button', { name: 'Reset demo workspace' }).click();
  await drawer(page).getByRole('button', { name: 'Reset and start again' }).click();
  await expect(page).toHaveURL(/\/staff$/);
  await expect(page.getByText('Next in the queue')).toBeVisible();
  await expect(page.getByText(reference)).toHaveCount(0);
});

test.describe('offline', () => {
  test.use({ allowConsole: /ERR_INTERNET|Failed to load|NetworkError|offline|access control/i });
  test(
    'a week that cannot be loaded is not shown as empty',
    { tag: '@hosted' },
    async ({ page, context }) => {
      await startSimulation(page);
      await page.goto('/staff/calendar');
      await expect(page.locator('.cal-grid, .agenda').first()).toBeVisible();
      await context.setOffline(true);
      await page.getByRole('button', { name: 'Next week' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.locator('.cal-grid, .agenda')).toHaveCount(0);
      await context.setOffline(false);
      await page.getByRole('alert').getByRole('button').click();
      await expect(page.locator('.cal-grid, .agenda').first()).toBeVisible();
    },
  );
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the login form cannot put a password in the address', { tag: '@hosted' }, async ({ page }) => {
    await page.goto('/staff/login');
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeDisabled();
    await expect(page.locator('.login-form')).toHaveAttribute('method', 'post');
  });
});

test.describe('authorized access', { tag: '@hosted' }, () => {
  test.use({ allowConsole: /status of (401|403)/ });

  test('is refused with a wrong password and without a session', async ({ page }) => {
    await page.goto('/staff/login');
    await page.getByLabel('Work email').fill('admin@velora.example');
    await page.getByLabel('Password').fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText('not correct');
    await page.evaluate(() => localStorage.setItem('velora-staff-mode', 'authorized'));
    await page.goto('/staff/appointments');
    await expect(page.getByText('Your staff session has ended.')).toBeVisible();
  });

  test('gives each role its own controls and ends on sign-out', async ({ page }) => {
    await signIn(page, 'viewer');
    await expect(page.getByText('Read-only, Staff workspace')).toBeVisible();
    await page.locator('.row-link').first().click();
    await expect(drawer(page).getByText('can read appointments but not change them')).toBeVisible();
    await expect(drawer(page).getByRole('button', { name: 'Check in' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.goto('/staff/availability');
    await expect(page.getByText('Only an administrator can change the schedule.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add shift' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/staff\/login$/);

    await signIn(page, 'admin');
    await page.goto('/staff/availability');
    await expect(page.getByRole('button', { name: 'Add shift' })).toBeVisible();
    await page.goto('/staff/settings');
    await expect(page.getByRole('button', { name: 'Reset demo workspace' })).toHaveCount(0);
  });
});
