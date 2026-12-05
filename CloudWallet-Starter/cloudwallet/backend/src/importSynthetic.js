import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeAuditLog } from './audit.js';
import { closeDb, getDb } from './db.js';
import { seedDatabase } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CSV_PATH = path.resolve(__dirname, '../../data/billing.csv');

export function parseBillingCsv(csvPath = DEFAULT_CSV_PATH) {
  const raw = fs.readFileSync(csvPath, 'utf8').trim();
  const lines = raw.split(/\r?\n/);
  const headers = lines[0].split(',').map((h) => h.trim());
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(',');
    const record = {};
    headers.forEach((h, idx) => {
      record[h] = (cols[idx] || '').trim();
    });
    const cost = Number(record.cost_usd);
    if (!record.date || !record.department || !record.service || !Number.isFinite(cost) || cost <= 0) {
      throw new Error(`Invalid CSV row at line ${i + 1}`);
    }
    rows.push({
      lineNumber: i,
      date: record.date,
      department: record.department,
      service: ['Compute', 'Storage', 'Queries'].includes(record.service) ? record.service : 'Other',
      usageQuantity: record.usage_quantity,
      usageUnit: record.usage_unit,
      costUsd: cost,
      costExactStr: record.cost_usd,
      sourceRef: `billing_csv:${record.date}:${record.department}:${record.service}:${i}`,
    });
  }
  return rows;
}

export async function importSyntheticBilling(dbInstance = null, { companyId = null, actor = null, csvPath = DEFAULT_CSV_PATH } = {}) {
  const db = dbInstance || (await getDb());
  const csvRows = parseBillingCsv(csvPath);
  const csvTotalExact = csvRows.reduce((sum, r) => sum + r.costUsd, 0);

  let targetCompanyId = companyId;
  if (!targetCompanyId) {
    const seeded = await seedDatabase(db);
    targetCompanyId = seeded.companyId;
  }

  const effectiveActor = actor || { sub: 'system-import', name: 'Synthetic Billing Importer', email: '' };

  const result = await db.withTransaction(async (tx) => {
    // Ensure Cloud infrastructure category exists
    let catRes = await tx.query(
      `SELECT id FROM expense_categories WHERE company_id = $1 AND name = 'Cloud infrastructure' LIMIT 1`,
      [targetCompanyId]
    );
    if (catRes.rows.length === 0) {
      catRes = await tx.query(
        `INSERT INTO expense_categories (company_id, name, description, supports_cloud_service, is_active)
         VALUES ($1, 'Cloud infrastructure', 'AWS compute, storage, database, and query charges', TRUE, TRUE)
         RETURNING id`,
        [targetCompanyId]
      );
    }
    const categoryId = catRes.rows[0].id;

    // Ensure Cloud Budget account exists
    let acctRes = await tx.query(
      `SELECT id FROM financial_accounts WHERE company_id = $1 AND account_type = 'Cloud Budget' ORDER BY created_at ASC LIMIT 1`,
      [targetCompanyId]
    );
    if (acctRes.rows.length === 0) {
      acctRes = await tx.query(
        `INSERT INTO financial_accounts (company_id, name, account_type, opening_balance, source_label, is_active)
         VALUES ($1, 'AWS Cloud Reserve', 'Cloud Budget', 1500.0, 'Manual Ledger', TRUE)
         RETURNING id`,
        [targetCompanyId]
      );
    }
    const accountId = acctRes.rows[0].id;

    // Map/create departments
    const deptMap = new Map();
    const uniqueDepts = [...new Set(csvRows.map((r) => r.department))];
    for (const deptName of uniqueDepts) {
      let dRes = await tx.query(
        `SELECT id FROM departments WHERE company_id = $1 AND name = $2 LIMIT 1`,
        [targetCompanyId, deptName]
      );
      if (dRes.rows.length === 0) {
        dRes = await tx.query(
          `INSERT INTO departments (company_id, name, description, manager_name, is_active)
           VALUES ($1, $2, 'Imported from synthetic AWS billing dataset', '', TRUE)
           RETURNING id`,
          [targetCompanyId, deptName]
        );
      }
      deptMap.set(deptName, dRes.rows[0].id);
    }

    let insertedCount = 0;
    let skippedCount = 0;

    for (const row of csvRows) {
      const departmentId = deptMap.get(row.department);
      const description = `Synthetic AWS ${row.service} usage (${row.usageQuantity} ${row.usageUnit})`;
      const insertRes = await tx.query(
        `INSERT INTO transactions (
           company_id, transaction_date, type, account_id, department_id, category_id,
           cloud_service, amount, description, reference_number, source, source_ref, status
         ) VALUES ($1, $2::date, 'expense', $3, $4, $5, $6, $7::numeric, $8, $9, 'synthetic_import', $10, 'posted')
         ON CONFLICT (company_id, source_ref) WHERE source_ref IS NOT NULL DO NOTHING
         RETURNING id`,
        [
          targetCompanyId,
          row.date,
          accountId,
          departmentId,
          categoryId,
          row.service,
          row.costExactStr,
          description,
          `SYN-${String(row.lineNumber).padStart(4, '0')}`,
          row.sourceRef,
        ]
      );
      if (insertRes.rows.length > 0) {
        insertedCount += 1;
      } else {
        skippedCount += 1;
      }
    }

    if (insertedCount > 0) {
      await writeAuditLog(tx, {
        companyId: targetCompanyId,
        actor: effectiveActor,
        action: 'imported',
        recordType: 'import',
        recordId: 'billing.csv',
        description: `Imported ${insertedCount} synthetic billing records (${skippedCount} already present)`,
        metadata: { insertedCount, skippedCount, csvRowCount: csvRows.length, csvTotalCents: csvTotalExact.toFixed(2) },
      });
    }

    const dbReconRes = await tx.query(
      `SELECT COUNT(*)::int AS row_count, COALESCE(SUM(amount), 0)::numeric(14,6) AS total_amount
       FROM transactions
       WHERE company_id = $1 AND source = 'synthetic_import' AND status = 'posted'`,
      [targetCompanyId]
    );

    const dbRowCount = Number(dbReconRes.rows[0].row_count);
    const dbTotal = Number(dbReconRes.rows[0].total_amount);

    return {
      companyId: targetCompanyId,
      csvRowCount: csvRows.length,
      insertedCount,
      skippedCount,
      dbSyntheticRowCount: dbRowCount,
      csvTotalExact: Number(csvTotalExact.toFixed(6)),
      csvTotalDisplay: csvTotalExact.toFixed(2),
      dbSyntheticTotalExact: Number(dbTotal.toFixed(6)),
      dbSyntheticTotalDisplay: dbTotal.toFixed(2),
      reconciled: dbRowCount === csvRows.length && dbTotal.toFixed(2) === csvTotalExact.toFixed(2),
    };
  });

  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  importSyntheticBilling()
    .then((report) => {
      console.log('Synthetic Billing Import & Reconciliation Report:');
      console.log(JSON.stringify(report, null, 2));
      return closeDb();
    })
    .catch(async (err) => {
      console.error('Import failed:', err);
      await closeDb();
      process.exit(1);
    });
}
