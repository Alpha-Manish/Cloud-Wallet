import { writeAuditLog } from '../audit.js';
import { HttpError, isClientRole, requireRole } from '../auth.js';
import { isIsoDate, isUuid } from '../http.js';

const ALLOWED_TYPES = ['incoming_funds', 'expense'];
const ALLOWED_STATUSES = ['draft', 'posted'];
const ALLOWED_SERVICES = ['Compute', 'Storage', 'Queries', 'Other'];

function buildTransactionFilters(auth, query = {}) {
  const clauses = ['t.company_id = $1'];
  const params = [auth.companyId];
  let idx = 2;

  if (isClientRole(auth)) {
    if (query.departmentId && isUuid(query.departmentId) && !auth.assignedDepartmentIds.includes(query.departmentId)) {
      throw new HttpError(403, 'Access denied to unassigned department transactions.', 'FORBIDDEN_SCOPE');
    }
    if (auth.assignedDepartmentIds.length === 0) {
      clauses.push('1 = 0');
    } else {
      clauses.push(`t.department_id = ANY($${idx++}::uuid[])`);
      params.push(auth.assignedDepartmentIds);
    }
  }

  if (query.startDate && isIsoDate(query.startDate)) {
    clauses.push(`t.transaction_date >= $${idx++}::date`);
    params.push(query.startDate);
  }
  if (query.endDate && isIsoDate(query.endDate)) {
    clauses.push(`t.transaction_date <= $${idx++}::date`);
    params.push(query.endDate);
  }
  if (query.departmentId && isUuid(query.departmentId)) {
    clauses.push(`t.department_id = $${idx++}::uuid`);
    params.push(query.departmentId);
  }
  if (query.accountId && isUuid(query.accountId)) {
    clauses.push(`t.account_id = $${idx++}::uuid`);
    params.push(query.accountId);
  }
  if (query.categoryId && isUuid(query.categoryId)) {
    clauses.push(`t.category_id = $${idx++}::uuid`);
    params.push(query.categoryId);
  }
  if (query.type && ALLOWED_TYPES.includes(query.type)) {
    clauses.push(`t.type = $${idx++}`);
    params.push(query.type);
  }
  if (query.status && ['draft', 'posted', 'voided'].includes(query.status)) {
    clauses.push(`t.status = $${idx++}`);
    params.push(query.status);
  }
  if (query.source && ['manual', 'synthetic_import'].includes(query.source)) {
    clauses.push(`t.source = $${idx++}`);
    params.push(query.source);
  }
  if (query.search && query.search.trim()) {
    clauses.push(
      `(t.description ILIKE $${idx} OR t.reference_number ILIKE $${idx} OR t.id::text ILIKE $${idx} OR COALESCE(d.name,'') ILIKE $${idx} OR COALESCE(c.name,'') ILIKE $${idx})`
    );
    params.push(`%${query.search.trim()}%`);
    idx += 1;
  }

  return { where: clauses.join(' AND '), params, nextIndex: idx };
}

export async function listTransactions(db, auth, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
  const offset = (page - 1) * pageSize;

  const { where, params, nextIndex } = buildTransactionFilters(auth, query);

  const countRes = await db.query(
    `SELECT COUNT(*)::int AS total
     FROM transactions t
     LEFT JOIN departments d ON d.id = t.department_id
     LEFT JOIN expense_categories c ON c.id = t.category_id
     WHERE ${where}`,
    params
  );
  const total = Number(countRes.rows[0].total);

  const listRes = await db.query(
    `SELECT
       t.id, t.company_id, t.transaction_date::text AS transaction_date, t.type,
       t.account_id, a.name AS account_name,
       t.department_id, d.name AS department_name,
       t.category_id, c.name AS category_name,
       t.cloud_service, t.amount::numeric(14,6),
       t.description, t.reference_number, t.source, t.status,
       t.voided_at, t.voided_by, t.void_reason,
       t.version, t.created_at, t.updated_at
     FROM transactions t
     JOIN financial_accounts a ON a.id = t.account_id
     LEFT JOIN departments d ON d.id = t.department_id
     LEFT JOIN expense_categories c ON c.id = t.category_id
     WHERE ${where}
     ORDER BY t.transaction_date DESC, t.created_at DESC
     LIMIT $${nextIndex} OFFSET $${nextIndex + 1}`,
    [...params, pageSize, offset]
  );

  return {
    items: listRes.rows.map((r) => ({ ...r, amount: Number(r.amount) })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function exportTransactionsCsv(db, auth, query = {}) {
  const { where, params } = buildTransactionFilters(auth, query);
  const res = await db.query(
    `SELECT
       t.id, t.transaction_date::text AS transaction_date, t.type,
       a.name AS account_name, d.name AS department_name, c.name AS category_name,
       t.cloud_service, t.amount::numeric(14,6), t.description, t.reference_number,
       t.source, t.status, t.created_at, t.updated_at
     FROM transactions t
     JOIN financial_accounts a ON a.id = t.account_id
     LEFT JOIN departments d ON d.id = t.department_id
     LEFT JOIN expense_categories c ON c.id = t.category_id
     WHERE ${where}
     ORDER BY t.transaction_date DESC, t.created_at DESC
     LIMIT 5000`,
    params
  );

  const escapeCsv = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'id', 'transaction_date', 'type', 'account', 'department', 'category',
    'cloud_service', 'amount', 'description', 'reference_number', 'source', 'status', 'created_at', 'updated_at',
  ];
  const lines = [headers.join(',')];
  for (const r of res.rows) {
    lines.push([
      r.id, r.transaction_date, r.type, r.account_name, r.department_name || '', r.category_name || '',
      r.cloud_service || '', Number(r.amount).toFixed(2), r.description, r.reference_number,
      r.source, r.status, r.created_at, r.updated_at,
    ].map(escapeCsv).join(','));
  }
  return lines.join('\n');
}

async function validateTransactionPayload(tx, companyId, body) {
  const transactionDate = body.transaction_date;
  if (!isIsoDate(transactionDate)) {
    throw new HttpError(400, 'transaction_date must be a valid YYYY-MM-DD date.');
  }
  const type = body.type;
  if (!ALLOWED_TYPES.includes(type)) {
    throw new HttpError(400, 'type must be "incoming_funds" or "expense".');
  }
  const accountId = body.account_id;
  if (!isUuid(accountId)) throw new HttpError(400, 'Valid account_id is required.');

  const acctRes = await tx.query(
    'SELECT id, name, is_active FROM financial_accounts WHERE id = $1 AND company_id = $2',
    [accountId, companyId]
  );
  if (acctRes.rows.length === 0) throw new HttpError(404, 'Selected financial account does not exist.');

  let departmentId = body.department_id || null;
  let categoryId = body.category_id || null;
  if (type === 'expense') {
    if (!isUuid(departmentId)) throw new HttpError(400, 'Department is required for an expense.');
    if (!isUuid(categoryId)) throw new HttpError(400, 'Expense category is required for an expense.');
  }

  if (departmentId) {
    const deptRes = await tx.query(
      'SELECT id FROM departments WHERE id = $1 AND company_id = $2',
      [departmentId, companyId]
    );
    if (deptRes.rows.length === 0) throw new HttpError(404, 'Selected department does not exist.');
  }

  if (categoryId) {
    const catRes = await tx.query(
      'SELECT id FROM expense_categories WHERE id = $1 AND company_id = $2',
      [categoryId, companyId]
    );
    if (catRes.rows.length === 0) throw new HttpError(404, 'Selected expense category does not exist.');
  }

  const cloudService = body.cloud_service ? String(body.cloud_service).trim() : null;
  if (cloudService && !ALLOWED_SERVICES.includes(cloudService)) {
    throw new HttpError(400, `cloud_service must be one of: ${ALLOWED_SERVICES.join(', ')}`);
  }

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, 'Amount must be a positive number.');
  }

  const status = body.status ? String(body.status) : 'posted';
  if (!ALLOWED_STATUSES.includes(status)) {
    throw new HttpError(400, 'status must be "draft" or "posted".');
  }

  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const referenceNumber = typeof body.reference_number === 'string' ? body.reference_number.trim() : '';

  return {
    transactionDate,
    type,
    accountId,
    departmentId,
    categoryId,
    cloudService: type === 'expense' ? cloudService : null,
    amount,
    status,
    description,
    referenceNumber,
  };
}

export async function createTransaction(db, auth, body, headers = {}) {
  requireRole(auth, ['cfo']);
  const idempotencyKey = headers['idempotency-key'] || body.idempotency_key || null;

  return db.withTransaction(async (tx) => {
    if (idempotencyKey) {
      const existing = await tx.query(
        `SELECT *, transaction_date::text AS transaction_date FROM transactions
         WHERE company_id = $1 AND idempotency_key = $2`,
        [auth.companyId, String(idempotencyKey)]
      );
      if (existing.rows.length > 0) {
        return { ...existing.rows[0], amount: Number(existing.rows[0].amount), idempotentReplay: true };
      }
    }

    const v = await validateTransactionPayload(tx, auth.companyId, body);
    const ins = await tx.query(
      `INSERT INTO transactions (
         company_id, transaction_date, type, account_id, department_id, category_id,
         cloud_service, amount, description, reference_number, source, status, idempotency_key
       ) VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8::numeric, $9, $10, 'manual', $11, $12)
       RETURNING *, transaction_date::text AS transaction_date`,
      [
        auth.companyId, v.transactionDate, v.type, v.accountId, v.departmentId, v.categoryId,
        v.cloudService, v.amount, v.description, v.referenceNumber, v.status, idempotencyKey ? String(idempotencyKey) : null,
      ]
    );
    const created = ins.rows[0];

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'created',
      recordType: 'transaction',
      recordId: created.id,
      description: `Created ${v.status} ${v.type} of ${v.amount.toFixed(2)} on ${v.transactionDate}${v.description ? ` (${v.description})` : ''}`,
      metadata: { type: v.type, amount: v.amount, status: v.status },
    });

    return { ...created, amount: Number(created.amount) };
  });
}

export async function updateTransaction(db, auth, id, body) {
  requireRole(auth, ['cfo']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid transaction ID.');
  const expectedVersion = Number(body.version);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new HttpError(400, 'Valid version is required for concurrent edit protection.');
  }

  return db.withTransaction(async (tx) => {
    const curRes = await tx.query(
      'SELECT * FROM transactions WHERE id = $1 AND company_id = $2',
      [id, auth.companyId]
    );
    if (curRes.rows.length === 0) throw new HttpError(404, 'Transaction not found.');
    const cur = curRes.rows[0];
    if (cur.status === 'voided') {
      throw new HttpError(409, 'Voided transactions cannot be edited.', 'VOIDED_READ_ONLY');
    }
    if (cur.version !== expectedVersion) {
      throw new HttpError(409, 'Transaction was modified by another request. Refresh and retry.', 'VERSION_CONFLICT');
    }

    const v = await validateTransactionPayload(tx, auth.companyId, body);
    const upd = await tx.query(
      `UPDATE transactions
       SET transaction_date = $1::date, type = $2, account_id = $3, department_id = $4,
           category_id = $5, cloud_service = $6, amount = $7::numeric, description = $8,
           reference_number = $9, status = $10, version = version + 1, updated_at = NOW()
       WHERE id = $11 AND company_id = $12 AND version = $13
       RETURNING *, transaction_date::text AS transaction_date`,
      [
        v.transactionDate, v.type, v.accountId, v.departmentId, v.categoryId,
        v.cloudService, v.amount, v.description, v.referenceNumber, v.status,
        id, auth.companyId, expectedVersion,
      ]
    );

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'updated',
      recordType: 'transaction',
      recordId: id,
      description: `Updated ${v.type} transaction (${v.amount.toFixed(2)} on ${v.transactionDate}, status: ${v.status})`,
      metadata: { prevAmount: Number(cur.amount), newAmount: v.amount, status: v.status },
    });

    return { ...upd.rows[0], amount: Number(upd.rows[0].amount) };
  });
}

export async function voidTransaction(db, auth, id, body) {
  requireRole(auth, ['cfo']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid transaction ID.');
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason) throw new HttpError(400, 'A void reason is required for audit history.');

  return db.withTransaction(async (tx) => {
    const curRes = await tx.query(
      'SELECT * FROM transactions WHERE id = $1 AND company_id = $2',
      [id, auth.companyId]
    );
    if (curRes.rows.length === 0) throw new HttpError(404, 'Transaction not found.');
    const cur = curRes.rows[0];
    if (cur.status === 'voided') {
      throw new HttpError(409, 'Transaction is already voided.', 'ALREADY_VOIDED');
    }
    if (cur.status === 'draft') {
      throw new HttpError(409, 'Draft transactions should be deleted rather than voided.', 'DRAFT_DELETE_ONLY');
    }
    if (body.version !== undefined && Number(body.version) !== cur.version) {
      throw new HttpError(409, 'Transaction was modified concurrently. Refresh and retry.', 'VERSION_CONFLICT');
    }

    const upd = await tx.query(
      `UPDATE transactions
       SET status = 'voided', voided_at = NOW(), voided_by = $1, void_reason = $2,
           version = version + 1, updated_at = NOW()
       WHERE id = $3 AND company_id = $4
       RETURNING *, transaction_date::text AS transaction_date`,
      [auth.name || auth.email || auth.sub, reason, id, auth.companyId]
    );

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'voided',
      recordType: 'transaction',
      recordId: id,
      description: `Voided posted ${cur.type} of ${Number(cur.amount).toFixed(2)} — Reason: ${reason}`,
      metadata: { reason, amount: Number(cur.amount), type: cur.type },
    });

    return { ...upd.rows[0], amount: Number(upd.rows[0].amount) };
  });
}

export async function deleteDraftTransaction(db, auth, id) {
  requireRole(auth, ['cfo']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid transaction ID.');

  return db.withTransaction(async (tx) => {
    const curRes = await tx.query(
      'SELECT * FROM transactions WHERE id = $1 AND company_id = $2',
      [id, auth.companyId]
    );
    if (curRes.rows.length === 0) throw new HttpError(404, 'Transaction not found.');
    const cur = curRes.rows[0];
    if (cur.status !== 'draft') {
      throw new HttpError(
        409,
        'Only draft transactions can be deleted. Posted transactions must be voided to preserve audit history.',
        'POSTED_MUST_BE_VOIDED'
      );
    }

    await tx.query('DELETE FROM transactions WHERE id = $1 AND company_id = $2', [id, auth.companyId]);
    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'deleted',
      recordType: 'transaction',
      recordId: id,
      description: `Deleted draft ${cur.type} transaction (${Number(cur.amount).toFixed(2)})`,
    });

    return { deleted: true, id };
  });
}
