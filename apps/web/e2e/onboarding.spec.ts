import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

test('onboarding: answer, skip, resume, confirm habits/goals, then review and approve the weekly plan', async ({ page }) => {
  await signUp(page, 'Ravi');

  // A: profile
  await expect(page.getByRole('heading', { name: 'About you' })).toBeVisible();
  await page.getByLabel(/^Age/).fill('21');
  await page.getByLabel('Height (cm)').fill('172');
  await page.getByLabel('Weight (kg)').fill('68');
  await page.getByRole('button', { name: 'Save and continue' }).click();

  // B: routine
  await expect(page.getByRole('heading', { name: 'Your routine' })).toBeVisible();
  await page.getByLabel('Wake-up time').fill('06:30');
  await page.getByLabel('Bedtime').fill('23:00');
  await page.getByLabel('Lunch').fill('13:00');
  await page.getByRole('button', { name: 'Save and continue' }).click();

  // Resume after a refresh: lands on step C
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Health and fitness' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip step' }).click();

  // D: habits
  await page.getByLabel('Habits you want to build').fill('Read 20 minutes, Stretch');
  await page.getByLabel('Daily water target (ml)').fill('2500');
  await page.getByRole('button', { name: 'Save and continue' }).click();

  // E: calendar -> skip
  await expect(page.getByRole('heading', { name: 'Calendar' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip step' }).click();

  // F: goals
  await page.getByRole('button', { name: 'Add a goal' }).click();
  await page.getByLabel('Goal', { exact: true }).fill('Run 5 km');
  await page.getByRole('button', { name: 'Save and continue' }).click();

  // Review: untick one habit
  await expect(page.getByRole('heading', { name: 'Ready to plan your week' })).toBeVisible();
  await page.getByText('Stretch', { exact: true }).click();
  await page.getByRole('button', { name: 'Finish and see my weekly plan' }).click();

  // Weekly proposal appears; nothing is active until approved.
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Nothing changes until you press Approve')).toBeVisible();
  await expect(dialog.getByText('Lunch').first()).toBeVisible();
  await dialog.getByRole('button', { name: /Approve/ }).click();
  await expect(page.getByText('Plan approved')).toBeVisible();

  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Targets' }).click();
  await expect(page.getByLabel('Water per day (ml)')).toHaveValue('2500');
});
