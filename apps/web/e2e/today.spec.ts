import { expect, test } from '@playwright/test';
import { goTo, signUpSkipOnboarding } from './helpers';

test('dashboard: one API call; water and the checklist change at once and survive refresh', async ({ page }) => {
  await signUpSkipOnboarding(page);
  const water = page.getByRole('region', { name: 'Water' });
  await expect(water).toContainText('0 L');
  // After a fresh load, the dashboard's data comes from one endpoint (the rest is the app shell: who you are).
  const calls: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/') && r.method() === 'GET') calls.push(u.pathname); });
  await page.reload();
  await expect(water).toContainText('0 L');
  await page.waitForTimeout(500);
  const dataCalls = calls.filter((p) => !['/api/auth/me', '/api/auth/csrf', '/api/settings/preferences'].includes(p));
  expect(dataCalls).toEqual(['/api/dashboard']);
  for (const gone of ['Weeks', 'Check in', 'Moves', 'Today in your calendar', 'Tasks']) await expect(page.getByRole('region', { name: gone })).toHaveCount(0);
  await expect(page.getByText(/in activity/)).toHaveCount(0);

  await water.getByRole('button', { name: /Add a glass/ }).click();
  await expect(water).toContainText('0.25 L');

  const list = page.getByRole('region', { name: 'Activities' });
  await list.getByRole('button', { name: /Add all \d+/ }).click();
  for (const name of ['Walking', 'Stretching', 'Yoga', 'Strength training', 'Cycling', 'Meditation', 'Household work', 'Sleep on time']) {
    await expect(list.getByRole('checkbox', { name })).toBeVisible();
  }
  const walking = list.getByRole('checkbox', { name: 'Walking' });
  await walking.click();
  await expect(walking).toHaveAttribute('aria-checked', 'true');
  await expect(list).toContainText('1/12 done');
  // No time or duration on the checklist.
  await expect(list.getByText(/\d+\s?(min|h|:\d\d)/)).toHaveCount(0);

  const reading = page.getByRole('region', { name: 'Reading' });
  await reading.getByRole('button', { name: 'Start 5 pages a day' }).click();
  await expect(reading).toContainText('of 5 pages');
  await reading.getByRole('button', { name: 'Add 1 page' }).click();
  await expect(reading).toContainText(/^.*1\s*of 5 pages/);
  await page.waitForResponse((r) => r.url().endsWith('/api/today/save') && r.ok());

  await page.reload();
  await expect(page.getByRole('region', { name: 'Water' })).toContainText('0.25 L');
  await expect(page.getByRole('region', { name: 'Activities' }).getByRole('checkbox', { name: 'Walking' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('region', { name: 'Reading' })).toContainText('1of 5 pages');
  await expect(page.getByRole('main').getByText(/sleep tracking/i)).toHaveCount(0);
});

test('10 quick taps on water send one save request with the final amount', async ({ page }) => {
  await signUpSkipOnboarding(page);
  const water = page.getByRole('region', { name: 'Water' });
  await expect(water).toContainText('0 L');
  const saves: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('/api/today/save')) saves.push(r.postData() ?? ''); });
  const plus = water.getByRole('button', { name: /Add a glass/ });
  for (let i = 0; i < 10; i++) await plus.click({ delay: 0 });
  await expect(water).toContainText('2.5 L'); // shown before any server reply
  await page.waitForResponse((r) => r.url().endsWith('/api/today/save'));
  await page.waitForTimeout(1500);
  expect(saves).toHaveLength(1);
  expect(JSON.parse(saves[0]!)).toMatchObject({ waterMl: 2500, habits: [] });
  // Taking two back sends one more request with the new total.
  const minus = water.getByRole('button', { name: /Remove a glass/ });
  await minus.click(); await minus.click();
  await expect(water).toContainText('2 L');
  await page.waitForResponse((r) => r.url().endsWith('/api/today/save'));
  expect(saves).toHaveLength(2);
  expect(JSON.parse(saves[1]!)).toMatchObject({ waterMl: 2000 });
  await page.reload();
  await expect(page.getByRole('region', { name: 'Water' })).toContainText('2 L');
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
  await expect(page.getByText('Import a full Apple Health export')).toHaveCount(0);
  for (const h of ['Devices', 'Apple Health sync', 'iPhone Calendar sync', 'Sync history']) {
    await expect(page.getByRole('heading', { name: h })).toBeVisible();
  }
  // The phone address comes from the site itself, so it works from any network once hosted.
  await expect(page.getByText('https://lifeos-three-murex.vercel.app/api/device/health', { exact: true })).toBeVisible();
  await expect(page.getByText('https://lifeos-three-murex.vercel.app/api/device/calendar', { exact: true })).toBeVisible();
  await page.getByLabel('Device name').fill('Raja iPhone');
  await page.getByRole('button', { name: 'Add device and get a key' }).click();
  const key = (await page.getByRole('dialog').locator('code').first().textContent()) ?? '';
  expect(key).toMatch(/^lfd_/);
  await page.getByRole('button', { name: "I've copied it" }).click();
  await expect(page.getByText('Raja iPhone')).toBeVisible();
  await expect(page.getByText('Waiting for first sync')).toBeVisible();
  // The phone sends steps with only the key; the page then shows it as connected, with history.
  const sent = await page.request.post('/api/device/health', { headers: { Authorization: `Bearer ${key}` }, data: { steps: 6500, activeEnergyKcal: 245, distanceKm: 4.2 } });
  expect(sent.status()).toBe(200);
  await page.reload();
  await page.getByRole('tab', { name: 'iPhone' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Raja iPhone' }).getByText('Connected', { exact: true })).toBeVisible();
  await expect(page.getByText('6,500 steps, 245 kcal, 4.2 km')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Saved' })).toBeVisible();
  // Revoking needs a confirmation and then stops the key.
  await page.getByRole('button', { name: 'Revoke' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Revoke' }).click();
  await expect(page.getByText('Raja iPhone can no longer send data')).toBeVisible();
  expect((await page.request.post('/api/device/health', { headers: { Authorization: `Bearer ${key}` }, data: { steps: 1 } })).status()).toBe(401);
  await page.getByRole('tab', { name: 'Look & reminders' }).click();
  await page.getByLabel('Remind me before calendar events').click();
  await page.getByRole('option', { name: '15 minutes before' }).click();
  await page.getByLabel('Animations').uncheck();
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/motion-off/);
});
