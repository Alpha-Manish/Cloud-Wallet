import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, getDb } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

export async function runMigrations(dbInstance = null) {
  const db = dbInstance || (await getDb());
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await db.query('SELECT filename FROM schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.filename));
  const newlyApplied = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await db.withTransaction(async (tx) => {
      // Split carefully or execute full script; pg & PGlite both support multi-statement queries
      // Note: pgcrypto may not be available in PGlite WASM, and gen_random_uuid() is built into PG13+
      const cleanedSql = db.mode === 'local-pglite'
        ? sql.replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/gi, '')
        : sql;
      await tx.exec(cleanedSql);
      await tx.query(
        'INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
        [file]
      );
    });
    newlyApplied.push(file);
  }

  return { applied: newlyApplied, totalMigrations: files.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then((res) => {
      console.log('Migrations complete:', res);
      return closeDb();
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await closeDb();
      process.exit(1);
    });
}
