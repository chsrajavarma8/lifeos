import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${process.env.E2E_WEB_PORT ?? '5174'}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-360', use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 780 }, hasTouch: true } },
  ],
  webServer: {
    command: 'node scripts/e2e-serve.mjs',
    cwd: '../..',
    url: `http://localhost:${process.env.E2E_WEB_PORT ?? '5174'}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
