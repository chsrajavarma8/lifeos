import { execSync } from 'node:child_process';

/** Apply migrations to the dedicated test database before any test runs. */
export default function setup() {
  const url =
    process.env.TEST_DATABASE_URL ?? 'postgresql://lifeos:lifeos@localhost:5432/lifeos_test?schema=public';
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
