import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeAuditLog } from './audit.js';
import { closeDb, getDb } from './db.js';
import { runMigrations } from './migrate.js';
import { hashPassword } from './password.js';

const DEFAULT_CATEGORIES = [
  { name: 'Cloud infrastructure', description: 'AWS compute, storage, database, and query charges', supports_cloud_service: true },
  { name: 'Software subscriptions', description: 'SaaS licenses, observability, and developer tools', supports_cloud_service: false },
  { name: 'Marketing', description: 'Campaigns, sponsorships, and growth spend', supports_cloud_service: false },
  { name: 'Salaries', description: 'Payroll, contractors, and benefits', supports_cloud_service: false },
  { name: 'Office expenses', description: 'Workspace, equipment, and utilities', supports_cloud_service: false },
  { name: 'Travel', description: 'Flights, lodging, and conferences', supports_cloud_service: false },
  { name: 'Other', description: 'Miscellaneous operational expenses', supports_cloud_service: false },
];

const DEFAULT_DEPARTMENTS = [
  { name: 'Engineering', description: 'Core platform, infrastructure, and product engineering', manager_name: 'Maya Lin' },
  { name: 'Analytics', description: 'Data engineering, BI, and FinOps telemetry', manager_name: 'Devon Patel' },
  { name: 'Marketing', description: 'Demand generation, brand, and digital campaigns', manager_name: 'Elena Rostova' },
];

const DEFAULT_ACCOUNTS = [
  { name: 'Operating Bank Account', account_type: 'Bank', opening_balance: 5000.0 },
  { name: 'AWS Cloud Reserve', account_type: 'Cloud Budget', opening_balance: 1500.0 },
  { name: 'Petty Cash', account_type: 'Cash', opening_balance: 250.0 },
];

const DEFAULT_CLIENTS = [
  { name: 'Acme Engineering', contact_email: 'client.eng@cloudwallet.local', notes: 'Dedicated Engineering cloud & platform client' },
  { name: 'Growth Marketing', contact_email: 'client.mkt@cloudwallet.local', notes: 'Dedicated Marketing analytics & campaign client' },
];

export const DEMO_CREDENTIALS = [
  {
    email: 'owner@cloudwallet.local',
    password: 'OwnerDemo123!',
    role: 'owner',
    displayName: 'Alex Morgan',
    title: 'Owner / CEO',
    sub: 'demo-owner',
  },
  {
    email: 'cfo@cloudwallet.local',
    password: 'CfoDemo123!',
    role: 'cfo',
    displayName: 'Jordan Lee',
    title: 'Chief Financial Officer',
    sub: 'demo-cfo',
  },
  {
    email: 'client.eng@cloudwallet.local',
    password: 'ClientDemo123!',
    role: 'client',
    displayName: 'Sam Rivera',
    title: 'Client (Engineering)',
    sub: 'demo-client-eng',
    departmentName: 'Engineering',
    clientName: 'Acme Engineering',
  },
  {
    email: 'client.mkt@cloudwallet.local',
    password: 'ClientDemo123!',
    role: 'client',
    displayName: 'Taylor Kim',
    title: 'Client (Marketing)',
    sub: 'demo-client-mkt',
    departmentName: 'Marketing',
    clientName: 'Growth Marketing',
  },
];

export async function seedDatabase(dbInstance = null) {
  const db = dbInstance || (await getDb());
  await runMigrations(db);

  return db.withTransaction(async (tx) => {
    const existingCompanies = await tx.query('SELECT id, name FROM companies ORDER BY created_at ASC LIMIT 1');
    let companyId;
    let createdCompany = false;

    if (existingCompanies.rows.length > 0) {
      companyId = existingCompanies.rows[0].id;
    } else {
      const compRes = await tx.query(
        `INSERT INTO companies (name, logo_url, reporting_timezone, currency, reporting_start_day, warning_threshold)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        ['CloudWallet FinOps', '', 'UTC', 'USD', 1, 80]
      );
      companyId = compRes.rows[0].id;
      createdCompany = true;
    }

    const deptIdByName = new Map();
    for (const dept of DEFAULT_DEPARTMENTS) {
      await tx.query(
        `INSERT INTO departments (company_id, name, description, manager_name, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (company_id, name) DO NOTHING`,
        [companyId, dept.name, dept.description, dept.manager_name]
      );
      const dRes = await tx.query(
        'SELECT id FROM departments WHERE company_id = $1 AND name = $2',
        [companyId, dept.name]
      );
      if (dRes.rows[0]) deptIdByName.set(dept.name, dRes.rows[0].id);
    }

    for (const cat of DEFAULT_CATEGORIES) {
      await tx.query(
        `INSERT INTO expense_categories (company_id, name, description, supports_cloud_service, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (company_id, name) DO NOTHING`,
        [companyId, cat.name, cat.description, cat.supports_cloud_service]
      );
    }

    for (const acct of DEFAULT_ACCOUNTS) {
      await tx.query(
        `INSERT INTO financial_accounts (company_id, name, account_type, opening_balance, source_label, is_active)
         VALUES ($1, $2, $3, $4, 'Manual Ledger', TRUE)
         ON CONFLICT (company_id, name) DO NOTHING`,
        [companyId, acct.name, acct.account_type, acct.opening_balance]
      );
    }

    // Seed a sample subaccount under AWS Cloud Reserve
    const parentAcctRes = await tx.query(
      `SELECT id FROM financial_accounts WHERE company_id = $1 AND name = 'AWS Cloud Reserve' LIMIT 1`,
      [companyId]
    );
    if (parentAcctRes.rows[0]) {
      await tx.query(
        `INSERT INTO financial_accounts (company_id, name, account_type, opening_balance, source_label, is_active, parent_account_id)
         VALUES ($1, 'AWS Compute Subaccount', 'Cloud Budget', 500.0, 'Manual Ledger', TRUE, $2)
         ON CONFLICT (company_id, name) DO NOTHING`,
        [companyId, parentAcctRes.rows[0].id]
      );
    }

    const clientIdByName = new Map();
    for (const cl of DEFAULT_CLIENTS) {
      await tx.query(
        `INSERT INTO clients (company_id, name, contact_email, notes, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         ON CONFLICT (company_id, name) DO NOTHING`,
        [companyId, cl.name, cl.contact_email, cl.notes]
      );
      const cRes = await tx.query(
        'SELECT id FROM clients WHERE company_id = $1 AND name = $2',
        [companyId, cl.name]
      );
      if (cRes.rows[0]) clientIdByName.set(cl.name, cRes.rows[0].id);
    }

    // Seed RBAC demo users
    for (const demo of DEMO_CREDENTIALS) {
      const existingMember = await tx.query(
        `SELECT id, password_hash FROM company_members WHERE company_id = $1 AND LOWER(email) = LOWER($2) LIMIT 1`,
        [companyId, demo.email]
      );
      let memberId;
      if (existingMember.rows.length > 0) {
        memberId = existingMember.rows[0].id;
        if (!existingMember.rows[0].password_hash) {
          await tx.query(
            `UPDATE company_members SET password_hash = $1, title = $2 WHERE id = $3`,
            [hashPassword(demo.password), demo.title, memberId]
          );
        }
      } else {
        const ins = await tx.query(
          `INSERT INTO company_members (company_id, cognito_sub, email, display_name, role, title, password_hash, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
           RETURNING id`,
          [companyId, demo.sub, demo.email, demo.displayName, demo.role, demo.title, hashPassword(demo.password)]
        );
        memberId = ins.rows[0].id;
      }

      if (demo.departmentName && deptIdByName.has(demo.departmentName)) {
        const deptId = deptIdByName.get(demo.departmentName);
        const clientId = demo.clientName ? clientIdByName.get(demo.clientName) || null : null;
        await tx.query(
          `INSERT INTO member_assignments (company_id, member_id, department_id, client_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (member_id, department_id) DO NOTHING`,
          [companyId, memberId, deptId, clientId]
        );
      }
    }

    // Seed default company-wide and department budgets for 2026-11 and current month
    const now = new Date();
    const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    for (const month of ['2026-11', currentMonth]) {
      await tx.query(
        `INSERT INTO budgets (company_id, department_id, budget_month, amount, notes)
         VALUES ($1, NULL, $2, $3, $4)
         ON CONFLICT (company_id, budget_month) WHERE department_id IS NULL DO NOTHING`,
        [companyId, month, 300.0, 'Default monthly company cloud & expense budget']
      );
      for (const [deptName, deptId] of deptIdByName.entries()) {
        await tx.query(
          `INSERT INTO budgets (company_id, department_id, budget_month, amount, notes)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (company_id, department_id, budget_month) WHERE department_id IS NOT NULL DO NOTHING`,
          [companyId, deptId, month, 100.0, `Default ${deptName} monthly budget`]
        );
      }
    }

    if (createdCompany) {
      await writeAuditLog(tx, {
        companyId,
        actor: { sub: 'system-seed', name: 'System Seed', email: '' },
        action: 'created',
        recordType: 'company',
        recordId: companyId,
        description: 'Initialized default company, RBAC demo users, clients, departments, categories, accounts, and budgets',
      });
    }

    return { companyId, createdCompany };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  seedDatabase()
    .then((res) => {
      console.log('Seed complete:', res);
      return closeDb();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await closeDb();
      process.exit(1);
    });
}
