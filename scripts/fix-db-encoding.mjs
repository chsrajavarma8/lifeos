// One-off repair for local databases created as WIN1252 (Windows default), which can't store emoji or
// non-Latin text. Copies `lifeos` into a new UTF-8 database, verifies row counts, swaps it in and keeps
// the old one as lifeos_win1252_backup. Test databases are simply recreated (they are rebuilt by tests).
// Usage: node scripts/fix-db-encoding.mjs   (with `npm run db:local` running)
import pg from 'pg';

const conn = (database) => new pg.Client({ host: 'localhost', port: 5432, user: 'lifeos', password: 'lifeos', database });
const admin = conn('postgres');
await admin.connect();
const enc = async (db) => (await admin.query('select pg_encoding_to_char(encoding) e from pg_database where datname=$1', [db])).rows[0]?.e;
const create = (db) => admin.query(`CREATE DATABASE "${db}" ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'`);
const kick = (db) => admin.query('select pg_terminate_backend(pid) from pg_stat_activity where datname=$1 and pid <> pg_backend_pid()', [db]);

for (const db of ['lifeos_test', 'lifeos_e2e']) {
  if ((await enc(db)) === 'UTF8') continue;
  await kick(db);
  await admin.query(`DROP DATABASE IF EXISTS "${db}"`);
  await create(db);
  console.log(`${db}: recreated as UTF8`);
}

if ((await enc('lifeos')) !== 'UTF8') {
  await admin.query('DROP DATABASE IF EXISTS lifeos_utf8');
  await create('lifeos_utf8');
  const src = conn('lifeos');
  const dst = conn('lifeos_utf8');
  await src.connect(); await dst.connect();
  await src.query("SET client_encoding = 'UTF8'");

  // 1. Schema: types and tables, from the source catalog via Prisma's own migrations is simplest:
  //    replay every applied migration's SQL in order.
  const migs = (await src.query('select migration_name from _prisma_migrations where finished_at is not null and rolled_back_at is null order by migration_name')).rows;
  const fs = await import('node:fs');
  await dst.query(`CREATE TABLE "_prisma_migrations" (id varchar(36) PRIMARY KEY, checksum varchar(64) NOT NULL, finished_at timestamptz, migration_name varchar(255) NOT NULL, logs text, rolled_back_at timestamptz, started_at timestamptz NOT NULL DEFAULT now(), applied_steps_count integer NOT NULL DEFAULT 0)`);
  for (const m of migs) await dst.query(fs.readFileSync(`apps/api/prisma/migrations/${m.migration_name}/migration.sql`, 'utf8'));

  // 2. Data, row by row as JSON (keeps arrays, json and dates exact). Foreign keys off during the copy.
  await dst.query('SET session_replication_role = replica');
  const tables = (await src.query("select tablename from pg_tables where schemaname='public'")).rows.map((r) => r.tablename);
  const counts = {};
  for (const t of tables) {
    const rows = (await src.query(`select row_to_json(x)::text j from "${t}" x`)).rows;
    for (const r of rows) await dst.query(`insert into "${t}" select * from json_populate_record(null::"${t}", $1::json)`, [r.j]);
    counts[t] = rows.length;
  }
  await dst.query('SET session_replication_role = DEFAULT');
  for (const t of tables) {
    const n = Number((await dst.query(`select count(*) n from "${t}"`)).rows[0].n);
    if (n !== counts[t]) throw new Error(`Row count mismatch in ${t}: ${counts[t]} → ${n}. Nothing was swapped.`);
  }
  await src.end(); await dst.end();

  // 3. Swap.
  await kick('lifeos');
  await admin.query('DROP DATABASE IF EXISTS lifeos_win1252_backup');
  await admin.query('ALTER DATABASE lifeos RENAME TO lifeos_win1252_backup');
  await kick('lifeos_utf8');
  await admin.query('ALTER DATABASE lifeos_utf8 RENAME TO lifeos');
  console.log(`lifeos: copied ${Object.values(counts).reduce((a, b) => a + b, 0)} rows into UTF8; old database kept as lifeos_win1252_backup`);
}
await admin.end();
