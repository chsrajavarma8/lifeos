// Starts an isolated stack for Playwright: its own database (lifeos_e2e), API on :4100, web on :5174
// (E2E_WEB_PORT overrides the web port, e.g. when a dev server already took 5174).
const WEB = process.env.E2E_WEB_PORT ?? '5174';
// Multi-user mode, so every test signs up its own account and never touches your real data.
import { execSync, spawn } from 'node:child_process';

const url = process.env.E2E_DATABASE_URL ?? 'postgresql://lifeos:lifeos@localhost:5432/lifeos_e2e?schema=public';
const env = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL: url,
  PORT: '4100',
  HOST: '127.0.0.1',
  SINGLE_USER_MODE: 'false',
  API_PORT: '4100',
  WEB_PORT: WEB,
  LIFEOS_PUBLIC_SITE_URL: 'https://lifeos.example.vercel.app',
  TOKEN_ENCRYPTION_KEY: process.env.TOKEN_ENCRYPTION_KEY ?? Buffer.alloc(32, 9).toString('base64'),
  LOG_LEVEL: 'warn',
  REGISTER_RATE_LIMIT: '1000',
  API_RATE_LIMIT: '20000',
};
// Non-destructive: applies migrations (creating the database if needed). Tests use fresh accounts, so no wipe is needed.
execSync('npx prisma migrate deploy', { cwd: 'apps/api', env, stdio: 'inherit' });
const procs = [
  spawn('npx', ['tsx', 'src/index.ts'], { cwd: 'apps/api', env, stdio: 'inherit', shell: true }),
  spawn('npx', ['vite', '--port', WEB, '--strictPort'], { cwd: 'apps/web', env, stdio: 'inherit', shell: true }),
];
const stop = () => { for (const p of procs) p.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
