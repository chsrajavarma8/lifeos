import { expect, test } from '@playwright/test';
import { goTo, signUpSkipOnboarding } from './helpers';

test('plan a day: add tasks, propose, approve, complete a task; survives refresh', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await goTo(page, 'Daily Planner');
  await expect(page.getByRole('heading', { name: 'Daily Planner' })).toBeVisible();

  // Plan tomorrow so the test doesn't depend on the time of day.
  await page.getByRole('button', { name: 'Next day' }).click();
  await page.getByLabel('New task for this day').fill('Write lab report');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Write lab report', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Plan my day' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Write lab report')).toBeVisible();
  await dialog.getByRole('button', { name: /Approve/ }).click();
  await expect(page.getByRole('button', { name: /Move Write lab report/ })).toBeVisible();

  await page.getByRole('checkbox', { name: /Mark “Write lab report” done/ }).check();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Mark “Write lab report” not done/ })).toBeChecked();
});

test('calendar: Sunday-first month, add a weekly repeating event, see it on each week; settings has integrations', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await goTo(page, 'My Calendar');
  const heads = page.locator('abbr');
  await expect(heads.first()).toHaveText('Sun');
  await expect(heads.nth(6)).toHaveText('Sat');
  await page.getByRole('button', { name: 'Add event' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Physics lab');
  await dialog.getByLabel('Repeats').click();
  await page.getByRole('option', { name: 'Weekly' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('complementary').getByRole('button', { name: /Physics lab/ })).toBeVisible();
  // One occurrence in each remaining week of the 6-week grid.
  expect(await page.getByRole('button', { name: /, 1 event$/ }).count()).toBeGreaterThanOrEqual(3);
  await page.reload();
  await expect(page.getByRole('complementary').getByRole('button', { name: /Physics lab/ })).toBeVisible();

  await goTo(page, 'Settings');
  await page.getByRole('tab', { name: 'Integrations' }).click();
  await expect(page.getByText('No Gemini key saved yet.')).toBeVisible();
  await expect(page.getByLabel('OAuth client ID')).toBeVisible();
});
