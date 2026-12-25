import { defineConfig } from 'vitest/config';

const testDb =
  process.env.TEST_DATABASE_URL ?? 'postgresql://lifeos:lifeos@localhost:5432/lifeos_test?schema=public';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/globalSetup.ts'],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDb,
      TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      APP_URL: 'http://localhost:5173',
    },
  },
});
