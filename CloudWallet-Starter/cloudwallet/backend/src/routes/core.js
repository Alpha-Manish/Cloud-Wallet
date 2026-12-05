import { writeAuditLog } from '../audit.js';
import { HttpError, isClientRole, requireRole } from '../auth.js';
import { isUuid, isYearMonth } from '../http.js';
import { importSyntheticBilling, parseBillingCsv } from '../importSynthetic.js';

export async function getCompany(db, auth) {
  const res = await db.query(
    `SELECT c.*,
       (SELECT COUNT(*)::int FROM transactions t WHERE t.company_id = c.id) AS transaction_count
     FROM companies c WHERE c.id = $1`,
    [auth.companyId]
  );
  if (res.rows.length === 0) throw new HttpError(404, 'Company not found.', 'NOT_FOUND');
  return res.rows[0];
}

export async function updateCompany(db, auth, body) {
  requireRole(auth, ['owner']);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(400, 'Company name is required.');

  const logoUrl = typeof body.logo_url === 'string' ? body.logo_url.trim() : '';
  if (logoUrl && !/^https?:\/\/|^\/|^data:image\//i.test(logoUrl)) {
    throw new HttpError(400, 'Logo URL must be an http(s) URL, relative path, or image data URI.');
  }

  const timezone = typeof body.reporting_timezone === 'string' ? body.reporting_timezone.trim() : 'UTC';
  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : 'USD';
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new HttpError(400, 'Currency must be a 3-letter ISO code (e.g., USD, EUR, GBP).');
  }
  const reportingStartDay = Number(body.reporting_start_day ?? 1);
  if (!Number.isInteger(reportingStartDay) || reportingStartDay < 1 || reportingStartDay > 28) {
    throw new HttpError(400, 'Reporting start day must be an integer between 1 and 28.');
  }
  const warningThreshold = Number(body.warning_threshold ?? 80);
  if (!Number.isInteger(warningThreshold) || warningThreshold < 1 || warningThreshold > 100) {
    throw new HttpError(400, 'Warning threshold must be between 1 and 100.');
  }
  const expectedVersion = Number(body.version);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new HttpError(400, 'Valid record version is required for updates.');
  }

  return db.withTransaction(async (tx) => {
    const cur = await tx.query(
      `SELECT c.currency, c.version,
         (SELECT COUNT(*)::int FROM transactions t WHERE t.company_id = c.id) AS tx_count
       FROM companies c WHERE c.id = $1`,
      [auth.companyId]
    );
    if (cur.rows.length === 0) throw new HttpError(404, 'Company not found.');
    const existing = cur.rows[0];
    if (existing.version !== expectedVersion) {
      throw new HttpError(409, 'Company settings were modified by another user. Refresh and retry.', 'VERSION_CONFLICT');
    }
    if (existing.currency !== currency && Number(existing.tx_count) > 0) {
      throw new HttpError(
        409,
        'Currency cannot be changed directly after transactions exist. Use the Currency Migration workflow.',
        'CURRENCY_MIGRATION_REQUIRED'
      );
    }

    const updated = await tx.query(
      `UPDATE companies
       SET name = $1, logo_url = $2, reporting_timezone = $3, currency = $4,
           reporting_start_day = $5, warning_threshold = $6,
           version = version + 1, updated_at = NOW()
       WHERE id = $7 AND version = $8
       RETURNING *`,
      [name, logoUrl, timezone, currency, reportingStartDay, warningThreshold, auth.companyId, expectedVersion]
    );

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'updated',
      recordType: 'company',
      recordId: auth.companyId,
      description: `Updated company settings for ${name} (${timezone}, ${currency})`,
    });

    return updated.rows[0];
  });
}

export async function migrateCompanyCurrency(db, auth, body) {
  requireRole(auth, ['owner']);
  const targetCurrency = typeof body.target_currency === 'string' ? body.target_currency.trim().toUpperCase() : '';
  const conversionRate = Number(body.conversion_rate);
  if (!/^[A-Z]{3}$/.test(targetCurrency)) {
    throw new HttpError(400, 'Target currency must be a 3-letter ISO code.');
  }
  if (!Number.isFinite(conversionRate) || conversionRate <= 0) {
    throw new HttpError(400, 'Conversion rate must be a positive number.');
  }
  if (body.confirm !== true) {
    throw new HttpError(400, 'Explicit confirmation is required for currency migration.');
  }

  return db.withTransaction(async (tx) => {
    const compRes = await tx.query('SELECT currency FROM companies WHERE id = $1', [auth.companyId]);
    if (compRes.rows.length === 0) throw new HttpError(404, 'Company not found.');
    const prevCurrency = compRes.rows[0].currency;

    await tx.query(
      `UPDATE transactions SET amount = ROUND(amount * $1::numeric, 6), version = version + 1, updated_at = NOW()
       WHERE company_id = $2`,
      [conversionRate, auth.companyId]
    );
    await tx.query(
      `UPDATE financial_accounts SET opening_balance = ROUND(opening_balance * $1::numeric, 6), version = version + 1, updated_at = NOW()
       WHERE company_id = $2`,
      [conversionRate, auth.companyId]
    );
    await tx.query(
      `UPDATE budgets SET amount = ROUND(amount * $1::numeric, 2), version = version + 1, updated_at = NOW()
       WHERE company_id = $2`,
      [conversionRate, auth.companyId]
    );
    const updatedComp = await tx.query(
      `UPDATE companies SET currency = $1, version = version + 1, updated_at = NOW()
       WHERE id = $2 RETURNING *`,
      [targetCurrency, auth.companyId]
    );

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'currency_migrated',
      recordType: 'company',
      recordId: auth.companyId,
      description: `Migrated company currency from ${prevCurrency} to ${targetCurrency} at rate ${conversionRate}`,
      metadata: { prevCurrency, targetCurrency, conversionRate },
    });

    return updatedComp.rows[0];
  });
}

// --- DEPARTMENTS ---
export async function listDepartments(db, auth, query = {}) {
  const month = isYearMonth(query.month) ? query.month : new Date().toISOString().slice(0, 7);
  if (isClientRole(auth) && auth.assignedDepartmentIds.length === 0) {
    return [];
  }
  const clientScopeSql = isClientRole(auth) ? 'AND d.id = ANY($3::uuid[])' : '';
  const params = isClientRole(auth)
    ? [auth.companyId, month, auth.assignedDepartmentIds]
    : [auth.companyId, month];

  const res = await db.query(
    `SELECT
       d.*,
       COALESCE(SUM(CASE WHEN t.status = 'posted' AND t.type = 'expense' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS spending,
       COUNT(t.id) FILTER (WHERE t.status = 'posted' AND t.type = 'expense')::int AS transaction_count,
       (
         (SELECT COUNT(*)::int FROM transactions tx WHERE tx.department_id = d.id) +
         (SELECT COUNT(*)::int FROM budgets bx WHERE bx.department_id = d.id)
       )::int AS referenced_count,
       MAX(b.amount)::numeric(14,2) AS monthly_budget
     FROM departments d
     LEFT JOIN transactions t ON t.department_id = d.id AND t.company_id = d.company_id
     LEFT JOIN budgets b ON b.department_id = d.id AND b.company_id = d.company_id AND b.budget_month = $2
     WHERE d.company_id = $1 ${clientScopeSql}
     GROUP BY d.id
     ORDER BY d.is_active DESC, d.name ASC`,
    params
  );

  return res.rows.map((r) => {
    const spending = Number(r.spending);
    const budget = r.monthly_budget !== null ? Number(r.monthly_budget) : null;
    return {
      ...r,
      spending,
      budget,
      remaining_budget: budget !== null ? budget - spending : null,
      transaction_count: Number(r.transaction_count),
      referenced_count: Number(r.referenced_count),
    };
  });
}

export async function createDepartment(db, auth, body) {
  requireRole(auth, ['owner']);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(400, 'Department name is required.');
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const managerName = typeof body.manager_name === 'string' ? body.manager_name.trim() : '';
  const isActive = body.is_active !== false;

  return db.withTransaction(async (tx) => {
    const dup = await tx.query(
      'SELECT id FROM departments WHERE company_id = $1 AND LOWER(name) = LOWER($2)',
      [auth.companyId, name]
    );
    if (dup.rows.length > 0) throw new HttpError(409, `Department "${name}" already exists.`, 'DUPLICATE_NAME');

    const res = await tx.query(
      `INSERT INTO departments (company_id, name, description, manager_name, is_active)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [auth.companyId, name, description, managerName, isActive]
    );
    const dept = res.rows[0];

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'created',
      recordType: 'department',
      recordId: dept.id,
      description: `Created department "${name}" (Manager: ${managerName || 'Unassigned'})`,
    });
    return dept;
  });
}

export async function updateDepartment(db, auth, id, body) {
  requireRole(auth, ['owner']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid department ID.');
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(400, 'Department name is required.');
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const managerName = typeof body.manager_name === 'string' ? body.manager_name.trim() : '';
  const isActive = body.is_active !== false;
  const expectedVersion = Number(body.version);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new HttpError(400, 'Valid version is required.');
  }

  return db.withTransaction(async (tx) => {
    const cur = await tx.query('SELECT * FROM departments WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    if (cur.rows.length === 0) throw new HttpError(404, 'Department not found.');
    if (cur.rows[0].version !== expectedVersion) {
      throw new HttpError(409, 'Department was modified concurrently. Refresh and try again.', 'VERSION_CONFLICT');
    }

    const dup = await tx.query(
      'SELECT id FROM departments WHERE company_id = $1 AND LOWER(name) = LOWER($2) AND id <> $3',
      [auth.companyId, name, id]
    );
    if (dup.rows.length > 0) throw new HttpError(409, `Department "${name}" already exists.`, 'DUPLICATE_NAME');

    const res = await tx.query(
      `UPDATE departments
       SET name = $1, description = $2, manager_name = $3, is_active = $4,
           archived_at = CASE WHEN $4 = FALSE AND archived_at IS NULL THEN NOW() WHEN $4 = TRUE THEN NULL ELSE archived_at END,
           version = version + 1, updated_at = NOW()
       WHERE id = $5 AND company_id = $6 AND version = $7
       RETURNING *`,
      [name, description, managerName, isActive, id, auth.companyId, expectedVersion]
    );

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'updated',
      recordType: 'department',
      recordId: id,
      description: `Updated department "${name}" (Active: ${isActive})`,
    });
    return res.rows[0];
  });
}

export async function archiveDepartment(db, auth, id) {
  requireRole(auth, ['owner']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid department ID.');
  return db.withTransaction(async (tx) => {
    const res = await tx.query(
      `UPDATE departments
       SET is_active = FALSE, archived_at = NOW(), version = version + 1, updated_at = NOW()
       WHERE id = $1 AND company_id = $2
       RETURNING *`,
      [id, auth.companyId]
    );
    if (res.rows.length === 0) throw new HttpError(404, 'Department not found.');
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'archived',
      recordType: 'department',
      recordId: id,
      description: `Archived department "${res.rows[0].name}" while preserving financial history`,
    });
    return res.rows[0];
  });
}

export async function deleteDepartment(db, auth, id) {
  requireRole(auth, ['owner']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid department ID.');
  return db.withTransaction(async (tx) => {
    const cur = await tx.query('SELECT * FROM departments WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    if (cur.rows.length === 0) throw new HttpError(404, 'Department not found.');

    const refs = await tx.query(
      `SELECT
         (SELECT COUNT(*)::int FROM transactions WHERE department_id = $1) +
         (SELECT COUNT(*)::int FROM budgets WHERE department_id = $1) AS ref_count`,
      [id]
    );
    if (Number(refs.rows[0].ref_count) > 0) {
      throw new HttpError(
        409,
        'Department is referenced by transactions or budgets. Archive it instead to preserve history.',
        'REFERENCED_RECORD'
      );
    }

    await tx.query('DELETE FROM departments WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'deleted',
      recordType: 'department',
      recordId: id,
      description: `Deleted unused department "${cur.rows[0].name}"`,
    });
    return { deleted: true, id };
  });
}

// --- EXPENSE CATEGORIES ---
export async function listCategories(db, auth) {
  const res = await db.query(
    `SELECT
       c.*,
       COALESCE(SUM(CASE WHEN t.status = 'posted' AND t.type = 'expense' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS spending,
       COUNT(t.id) FILTER (WHERE t.status = 'posted' AND t.type = 'expense')::int AS transaction_count,
       (SELECT COUNT(*)::int FROM transactions tx WHERE tx.category_id = c.id) AS referenced_count
     FROM expense_categories c
     LEFT JOIN transactions t ON t.category_id = c.id AND t.company_id = c.company_id
     WHERE c.company_id = $1
     GROUP BY c.id
     ORDER BY c.is_active DESC, c.name ASC`,
    [auth.companyId]
  );
  return res.rows.map((r) => ({
    ...r,
    spending: Number(r.spending),
    transaction_count: Number(r.transaction_count),
    referenced_count: Number(r.referenced_count),
  }));
}

export async function createCategory(db, auth, body) {
  requireRole(auth, ['owner', 'cfo']);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(400, 'Category name is required.');
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const supportsCloudService = Boolean(body.supports_cloud_service);
  const isActive = body.is_active !== false;

  return db.withTransaction(async (tx) => {
    const dup = await tx.query(
      'SELECT id FROM expense_categories WHERE company_id = $1 AND LOWER(name) = LOWER($2)',
      [auth.companyId, name]
    );
    if (dup.rows.length > 0) throw new HttpError(409, `Category "${name}" already exists.`, 'DUPLICATE_NAME');

    const res = await tx.query(
      `INSERT INTO expense_categories (company_id, name, description, supports_cloud_service, is_active)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [auth.companyId, name, description, supportsCloudService, isActive]
    );
    const cat = res.rows[0];
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'created',
      recordType: 'expense_category',
      recordId: cat.id,
      description: `Created expense category "${name}"`,
    });
    return cat;
  });
}

export async function updateCategory(db, auth, id, body) {
  requireRole(auth, ['owner', 'cfo']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid category ID.');
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(400, 'Category name is required.');
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const supportsCloudService = Boolean(body.supports_cloud_service);
  const isActive = body.is_active !== false;
  const expectedVersion = Number(body.version);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new HttpError(400, 'Valid version is required.');
  }

  return db.withTransaction(async (tx) => {
    const cur = await tx.query('SELECT * FROM expense_categories WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    if (cur.rows.length === 0) throw new HttpError(404, 'Category not found.');
    if (cur.rows[0].version !== expectedVersion) {
      throw new HttpError(409, 'Category was modified concurrently. Refresh and retry.', 'VERSION_CONFLICT');
    }

    const dup = await tx.query(
      'SELECT id FROM expense_categories WHERE company_id = $1 AND LOWER(name) = LOWER($2) AND id <> $3',
      [auth.companyId, name, id]
    );
    if (dup.rows.length > 0) throw new HttpError(409, `Category "${name}" already exists.`, 'DUPLICATE_NAME');

    const res = await tx.query(
      `UPDATE expense_categories
       SET name = $1, description = $2, supports_cloud_service = $3, is_active = $4,
           archived_at = CASE WHEN $4 = FALSE AND archived_at IS NULL THEN NOW() WHEN $4 = TRUE THEN NULL ELSE archived_at END,
           version = version + 1, updated_at = NOW()
       WHERE id = $5 AND company_id = $6 AND version = $7
       RETURNING *`,
      [name, description, supportsCloudService, isActive, id, auth.companyId, expectedVersion]
    );
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'updated',
      recordType: 'expense_category',
      recordId: id,
      description: `Updated expense category "${name}"`,
    });
    return res.rows[0];
  });
}

export async function archiveCategory(db, auth, id) {
  requireRole(auth, ['owner', 'cfo']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid category ID.');
  return db.withTransaction(async (tx) => {
    const res = await tx.query(
      `UPDATE expense_categories
       SET is_active = FALSE, archived_at = NOW(), version = version + 1, updated_at = NOW()
       WHERE id = $1 AND company_id = $2
       RETURNING *`,
      [id, auth.companyId]
    );
    if (res.rows.length === 0) throw new HttpError(404, 'Category not found.');
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'archived',
      recordType: 'expense_category',
      recordId: id,
      description: `Archived expense category "${res.rows[0].name}"`,
    });
    return res.rows[0];
  });
}

export async function deleteCategory(db, auth, id) {
  requireRole(auth, ['owner', 'cfo']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid category ID.');
  return db.withTransaction(async (tx) => {
    const cur = await tx.query('SELECT * FROM expense_categories WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    if (cur.rows.length === 0) throw new HttpError(404, 'Category not found.');
    const refs = await tx.query('SELECT COUNT(*)::int AS ref_count FROM transactions WHERE category_id = $1', [id]);
    if (Number(refs.rows[0].ref_count) > 0) {
      throw new HttpError(409, 'Category is referenced by transactions. Archive it instead.', 'REFERENCED_RECORD');
    }
    await tx.query('DELETE FROM expense_categories WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'deleted',
      recordType: 'expense_category',
      recordId: id,
      description: `Deleted unused expense category "${cur.rows[0].name}"`,
    });
    return { deleted: true, id };
  });
}

// --- FINANCIAL ACCOUNTS ---
const ALLOWED_ACCOUNT_TYPES = ['Bank', 'Cash', 'Cloud Budget', 'Corporate Card', 'Other'];

export async function listAccounts(db, auth) {
  requireRole(auth, ['owner', 'cfo']);
  const res = await db.query(
    `SELECT
       a.*,
       p.name AS parent_account_name,
       COALESCE(SUM(CASE WHEN t.status = 'posted' AND t.type = 'incoming_funds' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS total_incoming,
       COALESCE(SUM(CASE WHEN t.status = 'posted' AND t.type = 'expense' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS total_expenses,
       COUNT(t.id)::int AS referenced_count
     FROM financial_accounts a
     LEFT JOIN financial_accounts p ON p.id = a.parent_account_id
     LEFT JOIN transactions t ON t.account_id = a.id AND t.company_id = a.company_id
     WHERE a.company_id = $1
     GROUP BY a.id, p.name
     ORDER BY a.is_active DESC, a.parent_account_id NULLS FIRST, a.name ASC`,
    [auth.companyId]
  );

  return res.rows.map((a) => {
    const opening = Number(a.opening_balance);
    const incoming = Number(a.total_incoming);
    const expenses = Number(a.total_expenses);
    return {
      ...a,
      opening_balance: opening,
      total_incoming: incoming,
      total_expenses: expenses,
      current_balance: opening + incoming - expenses,
      referenced_count: Number(a.referenced_count),
    };
  });
}

export async function createAccount(db, auth, body) {
  requireRole(auth, ['cfo']);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(400, 'Account name is required.');
  const accountType = ALLOWED_ACCOUNT_TYPES.includes(body.account_type) ? body.account_type : null;
  if (!accountType) throw new HttpError(400, `Account type must be one of: ${ALLOWED_ACCOUNT_TYPES.join(', ')}`);
  const openingBalance = Number(body.opening_balance ?? 0);
  if (!Number.isFinite(openingBalance)) throw new HttpError(400, 'Opening balance must be a valid number.');
  const isActive = body.is_active !== false;
  const parentAccountId = body.parent_account_id || null;
  if (parentAccountId && !isUuid(parentAccountId)) throw new HttpError(400, 'Invalid parent_account_id.');

  return db.withTransaction(async (tx) => {
    if (parentAccountId) {
      const parentRes = await tx.query('SELECT id FROM financial_accounts WHERE id = $1 AND company_id = $2', [parentAccountId, auth.companyId]);
      if (parentRes.rows.length === 0) throw new HttpError(404, 'Parent account not found.');
    }
    const dup = await tx.query(
      'SELECT id FROM financial_accounts WHERE company_id = $1 AND LOWER(name) = LOWER($2)',
      [auth.companyId, name]
    );
    if (dup.rows.length > 0) throw new HttpError(409, `Account "${name}" already exists.`, 'DUPLICATE_NAME');

    const res = await tx.query(
      `INSERT INTO financial_accounts (company_id, name, account_type, opening_balance, source_label, is_active, parent_account_id)
       VALUES ($1, $2, $3, $4, 'Manual Ledger', $5, $6) RETURNING *`,
      [auth.companyId, name, accountType, openingBalance, isActive, parentAccountId]
    );
    const acct = res.rows[0];
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'created',
      recordType: 'financial_account',
      recordId: acct.id,
      description: `Created ${parentAccountId ? 'subaccount' : accountType + ' account'} "${name}" with opening balance ${openingBalance.toFixed(2)}`,
    });
    return acct;
  });
}

export async function updateAccount(db, auth, id, body) {
  requireRole(auth, ['cfo']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid account ID.');
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(400, 'Account name is required.');
  const accountType = ALLOWED_ACCOUNT_TYPES.includes(body.account_type) ? body.account_type : null;
  if (!accountType) throw new HttpError(400, `Account type must be one of: ${ALLOWED_ACCOUNT_TYPES.join(', ')}`);
  const openingBalance = Number(body.opening_balance ?? 0);
  if (!Number.isFinite(openingBalance)) throw new HttpError(400, 'Opening balance must be a valid number.');
  const isActive = body.is_active !== false;
  const parentAccountId = body.parent_account_id || null;
  if (parentAccountId && (!isUuid(parentAccountId) || parentAccountId === id)) {
    throw new HttpError(400, 'Invalid parent_account_id.');
  }
  const expectedVersion = Number(body.version);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new HttpError(400, 'Valid version is required.');

  return db.withTransaction(async (tx) => {
    if (parentAccountId) {
      const parentRes = await tx.query('SELECT id FROM financial_accounts WHERE id = $1 AND company_id = $2', [parentAccountId, auth.companyId]);
      if (parentRes.rows.length === 0) throw new HttpError(404, 'Parent account not found.');
    }
    const cur = await tx.query('SELECT * FROM financial_accounts WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    if (cur.rows.length === 0) throw new HttpError(404, 'Account not found.');
    if (cur.rows[0].version !== expectedVersion) {
      throw new HttpError(409, 'Account was modified concurrently. Refresh and retry.', 'VERSION_CONFLICT');
    }

    const dup = await tx.query(
      'SELECT id FROM financial_accounts WHERE company_id = $1 AND LOWER(name) = LOWER($2) AND id <> $3',
      [auth.companyId, name, id]
    );
    if (dup.rows.length > 0) throw new HttpError(409, `Account "${name}" already exists.`, 'DUPLICATE_NAME');

    const res = await tx.query(
      `UPDATE financial_accounts
       SET name = $1, account_type = $2, opening_balance = $3, is_active = $4, parent_account_id = $5,
           archived_at = CASE WHEN $4 = FALSE AND archived_at IS NULL THEN NOW() WHEN $4 = TRUE THEN NULL ELSE archived_at END,
           version = version + 1, updated_at = NOW()
       WHERE id = $6 AND company_id = $7 AND version = $8
       RETURNING *`,
      [name, accountType, openingBalance, isActive, parentAccountId, id, auth.companyId, expectedVersion]
    );
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'updated',
      recordType: 'financial_account',
      recordId: id,
      description: `Updated account "${name}" (${accountType}, opening balance ${openingBalance.toFixed(2)})`,
    });
    return res.rows[0];
  });
}

export async function archiveAccount(db, auth, id) {
  requireRole(auth, ['cfo']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid account ID.');
  return db.withTransaction(async (tx) => {
    const res = await tx.query(
      `UPDATE financial_accounts
       SET is_active = FALSE, archived_at = NOW(), version = version + 1, updated_at = NOW()
       WHERE id = $1 AND company_id = $2 RETURNING *`,
      [id, auth.companyId]
    );
    if (res.rows.length === 0) throw new HttpError(404, 'Account not found.');
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'archived',
      recordType: 'financial_account',
      recordId: id,
      description: `Archived financial account "${res.rows[0].name}"`,
    });
    return res.rows[0];
  });
}

export async function deleteAccount(db, auth, id) {
  requireRole(auth, ['cfo']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid account ID.');
  return db.withTransaction(async (tx) => {
    const cur = await tx.query('SELECT * FROM financial_accounts WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    if (cur.rows.length === 0) throw new HttpError(404, 'Account not found.');
    const refs = await tx.query('SELECT COUNT(*)::int AS ref_count FROM transactions WHERE account_id = $1', [id]);
    if (Number(refs.rows[0].ref_count) > 0) {
      throw new HttpError(409, 'Account is referenced by transactions. Archive it instead.', 'REFERENCED_RECORD');
    }
    await tx.query('DELETE FROM financial_accounts WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'deleted',
      recordType: 'financial_account',
      recordId: id,
      description: `Deleted unused financial account "${cur.rows[0].name}"`,
    });
    return { deleted: true, id };
  });
}

// --- BUDGETS ---
export async function listBudgets(db, auth, query = {}) {
  const month = isYearMonth(query.month) ? query.month : null;
  if (isClientRole(auth) && auth.assignedDepartmentIds.length === 0) {
    return [];
  }
  const params = [auth.companyId];
  const clauses = ['b.company_id = $1'];
  if (month) {
    params.push(month);
    clauses.push(`b.budget_month = $${params.length}`);
  }
  if (isClientRole(auth)) {
    params.push(auth.assignedDepartmentIds);
    clauses.push(`b.department_id = ANY($${params.length}::uuid[])`);
  }
  const res = await db.query(
    `SELECT b.*, d.name AS department_name
     FROM budgets b
     LEFT JOIN departments d ON d.id = b.department_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY b.budget_month DESC, d.name ASC NULLS FIRST`,
    params
  );
  return res.rows.map((r) => ({ ...r, amount: Number(r.amount) }));
}

export async function upsertBudget(db, auth, body) {
  requireRole(auth, ['cfo']);
  const budgetMonth = body.budget_month;
  if (!isYearMonth(budgetMonth)) throw new HttpError(400, 'budget_month must be YYYY-MM.');
  const departmentId = body.department_id ? body.department_id : null;
  if (departmentId !== null && !isUuid(departmentId)) {
    throw new HttpError(400, 'Invalid department_id.');
  }
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new HttpError(400, 'Budget amount must be non-negative.');
  }
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

  return db.withTransaction(async (tx) => {
    if (departmentId) {
      const dept = await tx.query('SELECT name FROM departments WHERE id = $1 AND company_id = $2', [departmentId, auth.companyId]);
      if (dept.rows.length === 0) throw new HttpError(404, 'Department not found.');
    }

    const existing = departmentId
      ? await tx.query(
          'SELECT * FROM budgets WHERE company_id = $1 AND department_id = $2 AND budget_month = $3',
          [auth.companyId, departmentId, budgetMonth]
        )
      : await tx.query(
          'SELECT * FROM budgets WHERE company_id = $1 AND department_id IS NULL AND budget_month = $2',
          [auth.companyId, budgetMonth]
        );

    let saved;
    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      if (body.version !== undefined && Number(body.version) !== row.version) {
        throw new HttpError(409, 'Budget was modified concurrently. Refresh and retry.', 'VERSION_CONFLICT');
      }
      const upd = await tx.query(
        `UPDATE budgets SET amount = $1, notes = $2, version = version + 1, updated_at = NOW()
         WHERE id = $3 RETURNING *`,
        [amount, notes, row.id]
      );
      saved = upd.rows[0];
    } else {
      const ins = await tx.query(
        `INSERT INTO budgets (company_id, department_id, budget_month, amount, notes)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [auth.companyId, departmentId, budgetMonth, amount, notes]
      );
      saved = ins.rows[0];
    }

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: existing.rows.length > 0 ? 'updated' : 'created',
      recordType: 'budget',
      recordId: saved.id,
      description: `Set ${departmentId ? 'department' : 'company'} budget for ${budgetMonth} to ${amount.toFixed(2)}`,
    });

    return { ...saved, amount: Number(saved.amount) };
  });
}

// --- AUDIT LOGS ---
export async function listAuditLogs(db, auth, query = {}) {
  requireRole(auth, ['owner', 'cfo']);
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 25));
  const offset = (page - 1) * pageSize;

  const clauses = ['company_id = $1'];
  const params = [auth.companyId];
  let idx = 2;

  if (query.recordType) {
    clauses.push(`record_type = $${idx++}`);
    params.push(query.recordType);
  }
  if (query.action) {
    clauses.push(`action = $${idx++}`);
    params.push(query.action);
  }
  if (query.search) {
    clauses.push(`(description ILIKE $${idx} OR actor_name ILIKE $${idx} OR record_id ILIKE $${idx})`);
    params.push(`%${query.search.trim()}%`);
    idx += 1;
  }

  const where = clauses.join(' AND ');
  const countRes = await db.query(`SELECT COUNT(*)::int AS total FROM audit_logs WHERE ${where}`, params);
  const total = Number(countRes.rows[0].total);

  const listRes = await db.query(
    `SELECT * FROM audit_logs WHERE ${where}
     ORDER BY created_at DESC
     LIMIT $${idx} OFFSET $${idx + 1}`,
    [...params, pageSize, offset]
  );

  return {
    items: listRes.rows,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// --- SYNTHETIC IMPORT & RECONCILIATION ---
export async function getSyntheticReconciliation(db, auth) {
  requireRole(auth, ['owner', 'cfo']);
  const csvRows = parseBillingCsv();
  const csvTotalExact = csvRows.reduce((s, r) => s + r.costUsd, 0);
  const dbRes = await db.query(
    `SELECT COUNT(*)::int AS row_count, COALESCE(SUM(amount), 0)::numeric(14,6) AS total_amount
     FROM transactions
     WHERE company_id = $1 AND source = 'synthetic_import' AND status = 'posted'`,
    [auth.companyId]
  );
  const dbRowCount = Number(dbRes.rows[0].row_count);
  const dbTotal = Number(dbRes.rows[0].total_amount);

  return {
    csvRowCount: csvRows.length,
    dbSyntheticRowCount: dbRowCount,
    csvTotalExact: Number(csvTotalExact.toFixed(6)),
    csvTotalDisplay: csvTotalExact.toFixed(2),
    dbSyntheticTotalExact: Number(dbTotal.toFixed(6)),
    dbSyntheticTotalDisplay: dbTotal.toFixed(2),
    reconciled: dbRowCount === csvRows.length && dbTotal.toFixed(2) === csvTotalExact.toFixed(2),
  };
}

export async function runSyntheticImportEndpoint(db, auth) {
  requireRole(auth, ['owner']);
  return importSyntheticBilling(db, { companyId: auth.companyId, actor: auth });
}
