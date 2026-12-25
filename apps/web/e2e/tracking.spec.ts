import { expect, test } from '@playwright/test';
import { goTo, signUpSkipOnboarding } from './helpers';

test('log water, undo, and it survives refresh', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await goTo(page, 'Health');
  await expect(page.getByRole('heading', { name: 'Health', level: 1 })).toBeVisible();
  await expect(page.getByRole('img', { name: 'No water logged today' })).toBeVisible();

  await page.getByRole('button', { name: 'Add 250 millilitres' }).click();
  await page.getByRole('button', { name: 'Add 500 millilitres' }).click();
  await expect(page.getByRole('img', { name: /750 ml drunk today/ })).toBeVisible();

  await page.getByRole('button', { name: /Undo last entry of 500 ml/ }).click();
  await expect(page.getByRole('img', { name: /250 ml drunk today/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('img', { name: /250 ml drunk today/ })).toBeVisible();
});

test('create a habit from an example, complete it today, keeps after refresh', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await goTo(page, 'Habits');
  await expect(page.getByText('No habits yet')).toBeVisible();
  await page.getByRole('button', { name: 'Read 10 pages' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Name')).toHaveValue('Read 10 pages');
  await dialog.getByRole('button', { name: 'Add habit' }).click();
  await expect(dialog).toBeHidden();

  const box = page.getByRole('checkbox', { name: 'Mark done today' });
  await box.check();
  await expect(page.getByRole('checkbox', { name: 'Done today' })).toBeChecked();
  await expect(page.getByText(/1\s*day streak/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Done today' })).toBeChecked();
});
