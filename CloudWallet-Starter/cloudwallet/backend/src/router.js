import { computeAnalyticsSummary } from './analytics.js';
import { authenticateRequest, HttpError } from './auth.js';
import { getDb } from './db.js';
import { corsHeaders, jsonResponse, normalizeHeaders, parseJsonBody } from './http.js';
import {
  createClient,
  createUser,
  listClients,
  listUsers,
  loginUser,
  registerClientUser,
  updateClient,
  updateUser,
} from './routes/authAndUsers.js';
import {
  archiveAccount,
  archiveCategory,
  archiveDepartment,
  createAccount,
  createCategory,
  createDepartment,
  deleteAccount,
  deleteCategory,
  deleteDepartment,
  getCompany,
  getSyntheticReconciliation,
  listAccounts,
  listAuditLogs,
  listBudgets,
  listCategories,
  listDepartments,
  migrateCompanyCurrency,
  runSyntheticImportEndpoint,
  updateAccount,
  updateCategory,
  updateCompany,
  updateDepartment,
  upsertBudget,
} from './routes/core.js';
import {
  createTransaction,
  deleteDraftTransaction,
  exportTransactionsCsv,
  listTransactions,
  updateTransaction,
  voidTransaction,
} from './routes/transactions.js';

export async function routeRequest({ method, path, query = {}, headers = {}, rawBody = null, event = {} }) {
  const normMethod = (method || 'GET').toUpperCase();
  const normHeaders = normalizeHeaders(headers);

  if (normMethod === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders(), body: '' };
  }

  try {
    const db = await getDb();

    if (normMethod === 'GET' && path === '/') {
      return jsonResponse(200, {
        service: 'cloudwallet-api',
        ok: true,
        health: '/api/health',
      });
    }

    if (normMethod === 'GET' && path === '/api/health') {
      await db.query('SELECT 1');
      return jsonResponse(200, { ok: true, dbMode: db.mode, timestamp: new Date().toISOString() });
    }

    const body = ['POST', 'PUT', 'PATCH'].includes(normMethod) ? parseJsonBody(rawBody) : {};
    if (body === null) {
      throw new HttpError(400, 'Invalid JSON request body.', 'INVALID_JSON');
    }

    // Public Auth Endpoints
    if (normMethod === 'POST' && path === '/api/auth/login') {
      return jsonResponse(200, await loginUser(db, body));
    }
    if (normMethod === 'POST' && path === '/api/auth/register') {
      return jsonResponse(201, await registerClientUser(db, body));
    }

    const auth = await authenticateRequest(db, event, normHeaders);

    if (normMethod === 'GET' && path === '/api/me') {
      return jsonResponse(200, { user: auth });
    }

    // Users & Roles (Owner only)
    if (normMethod === 'GET' && path === '/api/users') {
      return jsonResponse(200, await listUsers(db, auth));
    }
    if (normMethod === 'POST' && path === '/api/users') {
      return jsonResponse(201, await createUser(db, auth, body));
    }
    let match = path.match(/^\/api\/users\/([^/]+)$/);
    if (match && normMethod === 'PUT') {
      return jsonResponse(200, await updateUser(db, auth, match[1], body));
    }

    // Clients (Owner manages, CFO reads, Client sees assigned)
    if (normMethod === 'GET' && path === '/api/clients') {
      return jsonResponse(200, await listClients(db, auth));
    }
    if (normMethod === 'POST' && path === '/api/clients') {
      return jsonResponse(201, await createClient(db, auth, body));
    }
    match = path.match(/^\/api\/clients\/([^/]+)$/);
    if (match && normMethod === 'PUT') {
      return jsonResponse(200, await updateClient(db, auth, match[1], body));
    }

    // Company
    if (normMethod === 'GET' && path === '/api/company') {
      return jsonResponse(200, await getCompany(db, auth));
    }
    if (normMethod === 'PUT' && path === '/api/company') {
      return jsonResponse(200, await updateCompany(db, auth, body));
    }
    if (normMethod === 'POST' && path === '/api/company/migrate-currency') {
      return jsonResponse(200, await migrateCompanyCurrency(db, auth, body));
    }

    // Departments
    if (normMethod === 'GET' && path === '/api/departments') {
      return jsonResponse(200, await listDepartments(db, auth, query));
    }
    if (normMethod === 'POST' && path === '/api/departments') {
      return jsonResponse(201, await createDepartment(db, auth, body));
    }
    match = path.match(/^\/api\/departments\/([^/]+)$/);
    if (match && normMethod === 'PUT') {
      return jsonResponse(200, await updateDepartment(db, auth, match[1], body));
    }
    if (match && normMethod === 'DELETE') {
      return jsonResponse(200, await deleteDepartment(db, auth, match[1]));
    }
    match = path.match(/^\/api\/departments\/([^/]+)\/archive$/);
    if (match && normMethod === 'POST') {
      return jsonResponse(200, await archiveDepartment(db, auth, match[1]));
    }

    // Categories
    if (normMethod === 'GET' && path === '/api/categories') {
      return jsonResponse(200, await listCategories(db, auth));
    }
    if (normMethod === 'POST' && path === '/api/categories') {
      return jsonResponse(201, await createCategory(db, auth, body));
    }
    match = path.match(/^\/api\/categories\/([^/]+)$/);
    if (match && normMethod === 'PUT') {
      return jsonResponse(200, await updateCategory(db, auth, match[1], body));
    }
    if (match && normMethod === 'DELETE') {
      return jsonResponse(200, await deleteCategory(db, auth, match[1]));
    }
    match = path.match(/^\/api\/categories\/([^/]+)\/archive$/);
    if (match && normMethod === 'POST') {
      return jsonResponse(200, await archiveCategory(db, auth, match[1]));
    }

    // Accounts
    if (normMethod === 'GET' && path === '/api/accounts') {
      return jsonResponse(200, await listAccounts(db, auth));
    }
    if (normMethod === 'POST' && path === '/api/accounts') {
      return jsonResponse(201, await createAccount(db, auth, body));
    }
    match = path.match(/^\/api\/accounts\/([^/]+)$/);
    if (match && normMethod === 'PUT') {
      return jsonResponse(200, await updateAccount(db, auth, match[1], body));
    }
    if (match && normMethod === 'DELETE') {
      return jsonResponse(200, await deleteAccount(db, auth, match[1]));
    }
    match = path.match(/^\/api\/accounts\/([^/]+)\/archive$/);
    if (match && normMethod === 'POST') {
      return jsonResponse(200, await archiveAccount(db, auth, match[1]));
    }

    // Transactions
    if (normMethod === 'GET' && path === '/api/transactions') {
      return jsonResponse(200, await listTransactions(db, auth, query));
    }
    if (normMethod === 'GET' && path === '/api/transactions/export') {
      const csv = await exportTransactionsCsv(db, auth, query);
      return {
        statusCode: 200,
        headers: {
          ...corsHeaders(),
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="cloudwallet-transactions.csv"',
        },
        body: csv,
      };
    }
    if (normMethod === 'POST' && path === '/api/transactions') {
      const created = await createTransaction(db, auth, body, normHeaders);
      return jsonResponse(created.idempotentReplay ? 200 : 201, created);
    }
    match = path.match(/^\/api\/transactions\/([^/]+)$/);
    if (match && normMethod === 'PUT') {
      return jsonResponse(200, await updateTransaction(db, auth, match[1], body));
    }
    if (match && normMethod === 'DELETE') {
      return jsonResponse(200, await deleteDraftTransaction(db, auth, match[1]));
    }
    match = path.match(/^\/api\/transactions\/([^/]+)\/void$/);
    if (match && normMethod === 'POST') {
      return jsonResponse(200, await voidTransaction(db, auth, match[1], body));
    }

    // Budgets
    if (normMethod === 'GET' && path === '/api/budgets') {
      return jsonResponse(200, await listBudgets(db, auth, query));
    }
    if (normMethod === 'PUT' && path === '/api/budgets') {
      return jsonResponse(200, await upsertBudget(db, auth, body));
    }

    // Analytics
    if (normMethod === 'GET' && path === '/api/analytics/summary') {
      return jsonResponse(200, await computeAnalyticsSummary(db, auth, query));
    }

    // Audit Logs
    if (normMethod === 'GET' && path === '/api/audit-logs') {
      return jsonResponse(200, await listAuditLogs(db, auth, query));
    }

    // Synthetic Import
    if (normMethod === 'GET' && path === '/api/import/synthetic/reconciliation') {
      return jsonResponse(200, await getSyntheticReconciliation(db, auth));
    }
    if (normMethod === 'POST' && path === '/api/import/synthetic') {
      return jsonResponse(200, await runSyntheticImportEndpoint(db, auth));
    }

    return jsonResponse(404, { error: `Route not found: ${normMethod} ${path}`, code: 'NOT_FOUND' });
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(err.statusCode, { error: err.message, code: err.code, details: err.details });
    }
    console.error('Unhandled API error:', err);
    return jsonResponse(500, { error: 'Internal server error', code: 'INTERNAL_ERROR' });
  }
}
