import { expect, test } from '@playwright/test';
import { goTo, signUpSkipOnboarding } from './helpers';

test('record a workout: build a routine, start it, tick sets, finish; survives refresh', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await goTo(page, 'Fitness');
  await expect(page.getByRole('heading', { name: 'Fitness', level: 1 })).toBeVisible();
  await page.getByRole('tab', { name: 'Routines' }).click();
  await page.getByRole('button', { name: 'New routine' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Home push');
  await dialog.getByLabel('Add exercise').selectOption({ label: 'Push-up' });
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await dialog.getByLabel('Sets').fill('2');
  await dialog.getByRole('button', { name: 'Save routine' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Start this routine' }).click();
  await expect(page.getByRole('region', { name: 'Push-up' })).toBeVisible();
  await page.getByRole('button', { name: 'Complete set 1 of Push-up' }).click();
  await expect(page.getByText(/^Rest \d/)).toBeVisible();
  await expect(page.getByText(/New personal record: Push-up/)).toBeVisible();
  await page.getByRole('button', { name: 'Skip rest' }).click();
  await page.getByRole('button', { name: 'Complete set 2 of Push-up' }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();

  await expect(page.getByRole('heading', { name: 'Recent workouts' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Home push' })).toBeVisible();
  await expect(page.getByText('2 sets')).toBeVisible();
  await page.getByRole('tab', { name: 'Records' }).click();
  await expect(page.getByRole('cell', { name: 'Push-up' })).toBeVisible();
});

test('nutrition: add a food to breakfast, totals are labelled estimated', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await goTo(page, 'Nutrition');
  await page.getByRole('button', { name: 'Add food to Breakfast' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Search foods').fill('idli');
  await dialog.getByRole('button', { name: /^Idli/ }).click();
  await dialog.getByLabel('Servings').fill('2');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('280 kcal').first()).toBeVisible();
  await expect(page.getByText('Estimated').first()).toBeVisible();
  await page.reload();
  await expect(page.getByText('Idli', { exact: true })).toBeVisible();
});
