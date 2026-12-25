// Measurement stack: API :4200 on the lifeos_perf database (test data only) with the SQL query counter,
// and the production web build served by `vite preview` on :5176 (proxying /api to :4200).
import { spawn } from 'node:child_process';

const env = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://lifeos:lifeos@localhost:5432/lifeos_perf?schema=public',
  PORT: '4200', HOST: '127.0.0.1', API_PORT: '4200',
  SINGLE_USER_MODE: 'true', PERF_STATS: '1',
  APP_URL: 'http://localhost:5176',
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  LOG_LEVEL: 'warn', API_RATE_LIMIT: '20000',
  GEMINI_API_KEY: '',
};
const procs = [
  spawn('npx', ['tsx', 'src/index.ts'], { cwd: 'apps/api', env, stdio: 'inherit', shell: true }),
  spawn('npx', ['vite', 'preview', '--port', '5176', '--strictPort'], { cwd: 'apps/web', env, stdio: 'inherit', shell: true }),
];
const stop = () => { for (const p of procs) p.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
