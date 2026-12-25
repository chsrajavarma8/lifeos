import { expect, test } from '@playwright/test';
import { goTo, signUpSkipOnboarding } from './helpers';

test('dashboard: pour water, add and tick the daily checklist, check in mood; all survive refresh', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await expect(page.getByRole('region', { name: 'Weeks' })).toContainText(/weeks? left|Last week/);
  await expect(page.getByRole('region', { name: 'Weeks' })).toContainText(/2027/);
  const habits = page.getByRole('region', { name: "Today's habits" });
  await expect(habits).toContainText('0/8 glasses');
  await habits.getByRole('button', { name: /Pour a glass/ }).first().click();
  await expect(habits).toContainText('1/8 glasses');

  await habits.getByRole('button', { name: /Add Gym, Read 10 pages, Practise English, Make a reel, No spend day/ }).click();
  const gym = habits.getByRole('checkbox', { name: 'Gym' });
  await expect(gym).toHaveAttribute('aria-checked', 'false');
  await gym.click();
  await expect(gym).toHaveAttribute('aria-checked', 'true');
  await expect(habits).toContainText('1/5 ticked');

  const checkIn = page.getByRole('region', { name: 'Check in' });
  await checkIn.getByRole('radiogroup', { name: 'Mood right now' }).getByRole('radio', { name: 'Good' }).click();
  await expect(checkIn).toContainText('Mood · Good');

  await page.reload();
  await expect(page.getByRole('region', { name: "Today's habits" })).toContainText('1/8 glasses');
  await expect(page.getByRole('region', { name: "Today's habits" }).getByRole('checkbox', { name: 'Gym' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('region', { name: 'Check in' })).toContainText('Mood · Good');
  // No sleep anywhere on the dashboard.
  await expect(page.getByRole('main').getByText(/sleep/i)).toHaveCount(0);
});

test('clear your mind: notes are saved as written, cannot be edited, and can be deleted', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await goTo(page, 'Clear your mind');
  await expect(page.getByRole('heading', { name: 'Clear your mind', level: 1 })).toBeVisible();
  await page.getByLabel("What's on your mind?").fill('i want to finish my projct this week and feel les stressed');
  await page.getByRole('button', { name: 'Save thought' }).click();
  const note = page.getByRole('article').first();
  await expect(note).toContainText("Can't be edited");
  await expect(note.getByRole('button', { name: /edit/i })).toHaveCount(0);
  await expect(note.getByRole('textbox')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.getByRole('article').first().getByRole('button', { name: 'Delete this note' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No notes yet')).toBeVisible();
});

test('settings: AI, iPhone health data and reminders tabs', async ({ page }) => {
  await signUpSkipOnboarding(page);
  await goTo(page, 'Settings');
  await page.getByRole('tab', { name: 'AI & suggestions' }).click();
  await expect(page.getByRole('heading', { name: 'Local AI (Ollama)' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Gemini for health & food' })).toBeVisible();
  await page.getByRole('tab', { name: 'iPhone' }).click();
  await expect(page.getByRole('heading', { name: 'iPhone Calendar → LIFEOS calendar' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Option 1 · Apple Health export' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Option 2 · iPhone Shortcut/ })).toBeVisible();
  await page.getByRole('button', { name: 'Create a device key' }).click();
  await expect(page.getByRole('dialog')).toContainText('lfd_');
  await page.getByRole('button', { name: "I've copied it" }).click();
  await expect(page.getByText('My iPhone')).toBeVisible();
  await page.getByRole('tab', { name: 'Look & reminders' }).click();
  await page.getByLabel('Remind me before calendar events').selectOption('15');
  await page.getByLabel('Animations').uncheck();
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/motion-off/);
});
