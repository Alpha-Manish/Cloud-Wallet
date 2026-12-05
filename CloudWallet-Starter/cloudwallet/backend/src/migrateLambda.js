import { closeDb, getDb } from './db.js';
import { importSyntheticBilling } from './importSynthetic.js';
import { runMigrations } from './migrate.js';
import { seedDatabase } from './seed.js';

/**
 * Controlled in-VPC Lambda runner for database initialization.
 * Invoke manually via AWS CLI or Console with:
 *   { "action": "migrate" } | { "action": "seed" } | { "action": "import_synthetic" }
 */
export async function handler(event = {}) {
  const action = event.action || 'migrate';
  const db = await getDb();

  try {
    if (action === 'migrate') {
      const res = await runMigrations(db);
      return { ok: true, action, result: res };
    }
    if (action === 'seed') {
      const res = await seedDatabase(db);
      return { ok: true, action, result: res };
    }
    if (action === 'import_synthetic') {
      const res = await importSyntheticBilling(db);
      return { ok: true, action, result: res };
    }
    throw new Error(`Unsupported migration action: ${action}`);
  } finally {
    await closeDb();
  }
}
