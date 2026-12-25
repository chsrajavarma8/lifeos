// Dev-only fallback when Docker is unavailable: runs a real PostgreSQL 17 server
// from npm binaries (no admin rights needed). Data lives in ./.data/pg.
// Usage: npm run db:local   (keep it running; Ctrl+C to stop)
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('.data/pg');
const fresh = !fs.existsSync(path.join(dir, 'PG_VERSION'));
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: 'lifeos',
  password: 'lifeos',
  port: 5432,
  persistent: true,
  // UTF-8 so emoji and non-Latin text (Telugu, ₹) can be stored; Windows would otherwise default to WIN1252.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
});

if (fresh) await pg.initialise();
await pg.start();
const admin = pg.getPgClient();
await admin.connect();
for (const db of ['lifeos', 'lifeos_test', 'lifeos_e2e']) {
  const row = (await admin.query('select pg_encoding_to_char(encoding) e from pg_database where datname = $1', [db])).rows[0];
  if (!row) await admin.query(`CREATE DATABASE "${db}" ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'`);
  else if (row.e !== 'UTF8') console.warn(`${db} is ${row.e}, not UTF8: run node scripts/fix-db-encoding.mjs`);
}
await admin.end();
console.log('PostgreSQL 17 running on localhost:5432 (user lifeos). Ctrl+C to stop.');

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
