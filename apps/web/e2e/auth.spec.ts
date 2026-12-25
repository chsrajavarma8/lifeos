import { expect, test } from '@playwright/test';
import { signUpSkipOnboarding } from './helpers';

test('new account: empty states, survives refresh, sign out and back in', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  const email = await signUpSkipOnboarding(page);

  // A new account shows empty states, never invented numbers.
  await expect(page.getByRole('region', { name: 'Food today' })).toContainText('No data yet');
  await expect(page.getByText(/(^|[^\d.])0%/)).toHaveCount(0); // a standalone 0%, not "80% humidity"

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Asha');

  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out of all devices' }).click();
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('wrong password!');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Email or password is incorrect');
  await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Asha');
});

test('no horizontal overflow on the main pages', async ({ page }) => {
  await signUpSkipOnboarding(page);
  for (const path of ['/', '/nutrition', '/nutrition?tab=list', '/planner', '/calendar', '/settings']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `overflow on ${path}`).toBeLessThanOrEqual(0);
  }
});
