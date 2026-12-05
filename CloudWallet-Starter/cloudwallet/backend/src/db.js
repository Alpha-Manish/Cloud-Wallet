import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { Pool } = pg;

let pool = null;
let pgliteInstance = null;

function buildSslConfig() {
  const sslMode = (process.env.PGSSLMODE || '').toLowerCase();
  const caPath = process.env.RDS_CA_BUNDLE_PATH;
  if (!sslMode || sslMode === 'disable') {
    return false;
  }
  const ssl = { rejectUnauthorized: sslMode === 'verify-full' || sslMode === 'verify-ca' || sslMode === 'require' };
  if (caPath && fs.existsSync(caPath)) {
    ssl.ca = fs.readFileSync(caPath, 'utf8');
  }
  return ssl;
}

export async function getDb() {
  const mode = process.env.DB_MODE || 'postgres';

  if (mode === 'local-pglite') {
    if (!pgliteInstance) {
      const { PGlite } = await import('@electric-sql/pglite');
      const dataDir = process.env.PGLITE_DATA_DIR || path.resolve(__dirname, '../.local-pgdata');
      fs.mkdirSync(dataDir, { recursive: true });
      pgliteInstance = new PGlite(dataDir);
      await pgliteInstance.waitReady;
    }
    return {
      mode: 'local-pglite',
      async query(sql, params = []) {
        return pgliteInstance.query(sql, params);
      },
      async exec(sql) {
        return pgliteInstance.exec(sql);
      },
      async withTransaction(fn) {
        return pgliteInstance.transaction(async (tx) => {
          return fn({
            query: (sql, params = []) => tx.query(sql, params),
            exec: (sql) => tx.exec(sql),
          });
        });
      },
    };
  }

  if (!pool) {
    const config = process.env.DATABASE_URL
      ? {
          connectionString: process.env.DATABASE_URL,
          ssl: buildSslConfig(),
          max: Number(process.env.PG_POOL_MAX || 3),
          idleTimeoutMillis: 10000,
          connectionTimeoutMillis: 5000,
        }
      : {
          host: process.env.PGHOST || '127.0.0.1',
          port: Number(process.env.PGPORT || 5432),
          database: process.env.PGDATABASE || 'cloudwallet',
          user: process.env.PGUSER || 'postgres',
          password: process.env.PGPASSWORD || '',
          ssl: buildSslConfig(),
          max: Number(process.env.PG_POOL_MAX || 3),
          idleTimeoutMillis: 10000,
          connectionTimeoutMillis: 5000,
        };
    pool = new Pool(config);
  }

  return {
    mode: 'postgres',
    async query(sql, params = []) {
      return pool.query(sql, params);
    },
    async exec(sql) {
      return pool.query(sql);
    },
    async withTransaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({
          query: (sql, params = []) => client.query(sql, params),
          exec: (sql) => client.query(sql),
        });
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

export async function closeDb() {
  if (pool) {
    await pool.end();
    pool = null;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
}
