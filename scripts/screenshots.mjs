/**
 * Takes the portfolio screenshots from the running preview (`npm run preview`).
 * Every picture shows the working app with data created during this run.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const base = process.env.BASE_URL ?? 'http://localhost:4399';
const out = 'docs/screenshots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();

async function shoot(width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const save = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    await sharp(await page.screenshot())
      .webp({ quality: 82 })
      .toFile(`${out}/${name}-${width}.webp`);
  };
  const open = async (path, ready) => {
    await page.goto(base + path);
    if (ready) await page.locator(ready).first().waitFor();
  };

  await open('/');
  await save('home');
  await open('/practitioners');
  await save('practitioners');
  await open('/book?service=preventive-health&step=3', '.time');
  await page.locator('.time').nth(1).click();
  await page.locator('.steps').evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().top - 40));
  await save('booking');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('#contact').waitFor();
  await page.getByRole('button', { name: 'Confirm demo booking' }).click();
  await page.locator('.confirmation').waitFor();
  await page
    .locator('.confirmation')
    .evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().top - 40));
  await save('confirmation');
  await open('/staff', '.report');
  await save('staff-overview');
  await open('/staff/calendar', '.cal-grid, .agenda');
  await save('staff-calendar');
  await page.locator('.cal-event, .agenda li button').first().click();
  await page.locator('.drawer .timeline').waitFor();
  await save('staff-appointment');
  await open('/staff/activity', '.previews');
  await save('staff-activity');
  await context.close();
}
await Promise.all([shoot(1440, 900), shoot(768, 1024), shoot(390, 844)]);
await browser.close();
