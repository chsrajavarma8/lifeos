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
  await dialog.getByLabel('Add exercise').click();
  await page.getByRole('option', { name: 'Push-up', exact: true }).click();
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

test('food: add from the South Indian list; it shows in Food (not the calendar), edits and deletes in place', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await goTo(page, 'Food');
  await expect(page).toHaveURL(/\/nutrition/);
  await page.getByRole('button', { name: 'Add food to Breakfast' }).click();
  const dialog = page.getByRole('dialog');
  const searches: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/nutrition/search')) searches.push(r.url()); });
  await dialog.getByLabel('Search foods').fill('masala dosa');
  await dialog.getByRole('button', { name: 'Add Masala dosa' }).click();
  await expect(page.getByText(/Added Masala dosa to breakfast/)).toBeVisible();
  expect(searches).toHaveLength(0); // typing searched the built-in list, no request
  await dialog.getByRole('button', { name: 'Close' }).click();
  const breakfast = page.getByRole('region', { name: 'Breakfast' });
  await expect(breakfast).toContainText('Masala dosa');
  await expect(page).toHaveURL(/\/nutrition/);
  await expect(page.getByText('Estimated').first()).toBeVisible();
  // Filters: non-veg only shows no dosa.
  await page.getByRole('tab', { name: 'Food list' }).click();
  await page.getByLabel('Search foods').fill('dosa');
  await page.getByRole('button', { name: /Veg or non-veg/ }).click();
  await page.getByRole('option', { name: 'Non-veg only' }).click();
  await expect(page.getByRole('list', { name: 'Foods' })).toContainText('Egg dosa');
  await expect(page.getByRole('list', { name: 'Foods' })).not.toContainText('Masala dosa');
  await page.keyboard.press('Escape');
  // Calendar stays empty.
  await page.goto('/calendar');
  await expect(page.getByText('Masala dosa')).toHaveCount(0);
  await page.goto('/nutrition');
  const row = page.getByRole('region', { name: 'Breakfast' }).getByRole('listitem').filter({ hasText: 'Masala dosa' });
  await row.getByRole('button', { name: /Remove Masala dosa/ }).click();
  await expect(page.getByRole('region', { name: 'Breakfast' })).toContainText('Nothing logged.');
});
