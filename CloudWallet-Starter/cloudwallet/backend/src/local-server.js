import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from './db.js';
import { importSyntheticBilling } from './importSynthetic.js';
import { runMigrations } from './migrate.js';
import { routeRequest } from './router.js';
import { seedDatabase } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

// Default local dev settings if not explicitly configured
if (!process.env.DB_MODE) process.env.DB_MODE = 'local-pglite';
if (!process.env.AUTH_MODE) process.env.AUTH_MODE = 'dev-bypass';

const PORT = Number(process.env.PORT || 4000);

async function bootstrap() {
  const db = await getDb();
  if (db.mode === 'local-pglite') {
    await runMigrations(db);
    await seedDatabase(db);
    // Ensure synthetic data is imported if database has no synthetic rows yet
    const check = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM transactions WHERE source = 'synthetic_import'`
    );
    if (Number(check.rows[0].cnt) === 0) {
      const report = await importSyntheticBilling(db);
      console.log('Auto-imported synthetic dataset for local dev:', report);
    }
  }

  const distDir = path.resolve(__dirname, '../../dist');
  const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
  };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      try {
        const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

        // Serve built frontend static assets for non-/api routes when dist/ exists
        if (req.method === 'GET' && !url.pathname.startsWith('/api')) {
          const indexPath = path.join(distDir, 'index.html');
          if (fs.existsSync(indexPath)) {
            const relPath = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
            const candidate = path.resolve(distDir, relPath);
            const targetFile = candidate.startsWith(distDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
              ? candidate
              : indexPath;
            const ext = path.extname(targetFile).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            res.end(fs.readFileSync(targetFile));
            return;
          }
        }

        const query = Object.fromEntries(url.searchParams.entries());
        const rawBody = chunks.length ? Buffer.concat(chunks).toString('utf8') : null;

        const result = await routeRequest({
          method: req.method,
          path: url.pathname,
          query,
          headers: req.headers,
          rawBody,
          event: {},
        });

        res.writeHead(result.statusCode, result.headers);
        res.end(result.body);
      } catch (err) {
        console.error('Local server error:', err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Internal server error' }));
      }
    });
  });

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`cloudwallet-api local dev server listening on http://127.0.0.1:${PORT}`);
    console.log(`  DB_MODE=${db.mode} | AUTH_MODE=${process.env.AUTH_MODE}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start cloudwallet-api:', err);
  process.exit(1);
});
