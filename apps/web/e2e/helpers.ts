import { expect, type Page } from '@playwright/test';

export const uniqueEmail = () => `e2e${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`;

/** Sign up a fresh account. Lands on onboarding. */
export async function signUp(page: Page, name = 'Asha') {
  const email = uniqueEmail();
  await page.goto('/register');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  return email;
}

/** Sign up and skip onboarding for tests that don't need it. */
export async function signUpSkipOnboarding(page: Page, name = 'Asha') {
  const email = await signUp(page, name);
  await page.getByRole('button', { name: 'Finish later' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
  return email;
}

/** Navigate using the sidebar (desktop) or bottom bar / More (mobile). */
export async function goTo(page: Page, label: string) {
  const sidebar = page.locator('nav').first().getByRole('link', { name: label, exact: true });
  if (await sidebar.isVisible()) return sidebar.click();
  const bottom = page.locator('nav').last().getByRole('link', { name: label });
  if (await bottom.isVisible()) return bottom.click();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('dialog').getByRole('link', { name: label }).click();
}
