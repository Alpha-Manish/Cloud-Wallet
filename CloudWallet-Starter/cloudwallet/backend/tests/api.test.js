import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-rbac-test-'));
process.env.DB_MODE = 'local-pglite';
process.env.PGLITE_DATA_DIR = tmpDir;
process.env.AUTH_MODE = 'local-session';

const { closeDb, getDb } = await import('../src/db.js');
const { runMigrations } = await import('../src/migrate.js');
const { seedDatabase } = await import('../src/seed.js');
const { importSyntheticBilling } = await import('../src/importSynthetic.js');
const { routeRequest } = await import('../src/router.js');

const callApi = async (method, urlPath, { body, token = '', headers = {}, query = {} } = {}) => {
  const reqHeaders = { 'content-type': 'application/json', ...headers };
  if (token) reqHeaders.authorization = `Bearer ${token}`;
  const res = await routeRequest({
    method,
    path: urlPath,
    query,
    headers: reqHeaders,
    rawBody: body ? JSON.stringify(body) : null,
    event: {},
  });
  return {
    status: res.statusCode,
    data: res.headers['Content-Type']?.includes('json') ? JSON.parse(res.body) : res.body,
  };
};

test('CloudWallet RBAC, Multi-Client Isolation & Financial Ledger Suite', async (t) => {
  const db = await getDb();
  await runMigrations(db);
  await seedDatabase(db);
  await importSyntheticBilling(db);

  // Login tokens
  let ownerToken = '';
  let cfoToken = '';
  let clientEngToken = '';
  let clientMktToken = '';

  await t.test('unauthenticated request is rejected with 401', async () => {
    const res = await callApi('GET', '/api/me');
    assert.equal(res.status, 401);
  });

  await t.test('login works for Owner, CFO, and both Client accounts', async () => {
    const o = await callApi('POST', '/api/auth/login', {
      body: { email: 'owner@cloudwallet.local', password: 'OwnerDemo123!' },
    });
    assert.equal(o.status, 200);
    assert.equal(o.data.user.role, 'owner');
    ownerToken = o.data.token;

    const c = await callApi('POST', '/api/auth/login', {
      body: { email: 'cfo@cloudwallet.local', password: 'CfoDemo123!' },
    });
    assert.equal(c.status, 200);
    assert.equal(c.data.user.role, 'cfo');
    cfoToken = c.data.token;

    const ce = await callApi('POST', '/api/auth/login', {
      body: { email: 'client.eng@cloudwallet.local', password: 'ClientDemo123!' },
    });
    assert.equal(ce.status, 200);
    assert.equal(ce.data.user.role, 'client');
    clientEngToken = ce.data.token;

    const cm = await callApi('POST', '/api/auth/login', {
      body: { email: 'client.mkt@cloudwallet.local', password: 'ClientDemo123!' },
    });
    assert.equal(cm.status, 200);
    assert.equal(cm.data.user.role, 'client');
    clientMktToken = cm.data.token;
  });

  await t.test('public registration only grants client role (never privileged)', async () => {
    const reg = await callApi('POST', '/api/auth/register', {
      body: {
        display_name: 'Public Signup',
        email: 'public.user@example.com',
        password: 'PublicPass123!',
        role: 'owner', // attempted privilege escalation must be ignored
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'client');
  });

  await t.test('Owner can manage users, clients, departments, company settings; denied financial mutations', async () => {
    // Allowed: list & create user
    const usersRes = await callApi('GET', '/api/users', { token: ownerToken });
    assert.equal(usersRes.status, 200);
    assert.ok(usersRes.data.length >= 4);

    // Allowed: create client
    const clRes = await callApi('POST', '/api/clients', {
      token: ownerToken,
      body: { name: 'Enterprise Alpha', contact_email: 'alpha@example.com' },
    });
    assert.equal(clRes.status, 201);

    // Allowed: read accounts & transactions (read-only)
    const acctsRead = await callApi('GET', '/api/accounts', { token: ownerToken });
    assert.equal(acctsRead.status, 200);

    // Denied: Owner cannot create financial accounts, transactions, or budgets
    const createAcct = await callApi('POST', '/api/accounts', {
      token: ownerToken,
      body: { name: 'Owner Blocked Account', account_type: 'Bank', opening_balance: 100 },
    });
    assert.equal(createAcct.status, 403);

    const createTx = await callApi('POST', '/api/transactions', {
      token: ownerToken,
      body: {
        transaction_date: '2026-11-15',
        type: 'incoming_funds',
        account_id: acctsRead.data[0].id,
        amount: 50,
      },
    });
    assert.equal(createTx.status, 403);

    const upsertBudget = await callApi('PUT', '/api/budgets', {
      token: ownerToken,
      body: { budget_month: '2026-11', amount: 999 },
    });
    assert.equal(upsertBudget.status, 403);
  });

  await t.test('CFO can manage accounts/subaccounts, transactions, voiding, budgets; denied user/company/dept management', async () => {
    // Denied: CFO cannot list/create users, update company, or create departments
    assert.equal((await callApi('GET', '/api/users', { token: cfoToken })).status, 403);
    assert.equal((await callApi('POST', '/api/departments', { token: cfoToken, body: { name: 'Illegal' } })).status, 403);
    const comp = (await callApi('GET', '/api/company', { token: cfoToken })).data;
    assert.equal((await callApi('PUT', '/api/company', { token: cfoToken, body: { ...comp, name: 'Hack' } })).status, 403);

    // Allowed: create subaccount
    const accts = (await callApi('GET', '/api/accounts', { token: cfoToken })).data;
    const bank = accts.find((a) => a.account_type === 'Bank');
    const subAcct = await callApi('POST', '/api/accounts', {
      token: cfoToken,
      body: { name: 'Bank Subaccount A', account_type: 'Bank', opening_balance: 200, parent_account_id: bank.id },
    });
    assert.equal(subAcct.status, 201);
    assert.equal(subAcct.data.parent_account_id, bank.id);

    // Allowed: create + void transaction + audit log
    const depts = (await callApi('GET', '/api/departments', { token: cfoToken })).data;
    const cats = (await callApi('GET', '/api/categories', { token: cfoToken })).data;
    const exp = await callApi('POST', '/api/transactions', {
      token: cfoToken,
      headers: { 'idempotency-key': 'cfo-idem-1' },
      body: {
        transaction_date: '2026-11-16',
        type: 'expense',
        account_id: bank.id,
        department_id: depts[0].id,
        category_id: cats[0].id,
        amount: 75,
        status: 'posted',
      },
    });
    assert.equal(exp.status, 201);

    const voidRes = await callApi('POST', `/api/transactions/${exp.data.id}/void`, {
      token: cfoToken,
      body: { reason: 'Test void by CFO' },
    });
    assert.equal(voidRes.status, 200);
    assert.equal(voidRes.data.status, 'voided');

    // Allowed: upsert budget
    const bRes = await callApi('PUT', '/api/budgets', {
      token: cfoToken,
      body: { budget_month: '2026-11', amount: 350 },
    });
    assert.equal(bRes.status, 200);
  });

  await t.test('Client role enforces strict cross-client data isolation and read-only access', async () => {
    // Engineering client sees ONLY Engineering department
    const engDepts = await callApi('GET', '/api/departments', { token: clientEngToken });
    assert.equal(engDepts.status, 200);
    assert.equal(engDepts.data.length, 1);
    assert.equal(engDepts.data[0].name, 'Engineering');

    // Marketing client sees ONLY Marketing department
    const mktDepts = await callApi('GET', '/api/departments', { token: clientMktToken });
    assert.equal(mktDepts.status, 200);
    assert.equal(mktDepts.data.length, 1);
    assert.equal(mktDepts.data[0].name, 'Marketing');

    const engDeptId = engDepts.data[0].id;
    const mktDeptId = mktDepts.data[0].id;

    // Cross-client direct ID access must fail with 403
    const crossTx = await callApi('GET', '/api/transactions', {
      token: clientEngToken,
      query: { departmentId: mktDeptId },
    });
    assert.equal(crossTx.status, 403);

    const crossAnalytics = await callApi('GET', '/api/analytics/summary', {
      token: clientMktToken,
      query: { departmentId: engDeptId },
    });
    assert.equal(crossAnalytics.status, 403);

    // Scoped analytics only includes assigned department
    const engSummary = await callApi('GET', '/api/analytics/summary', {
      token: clientEngToken,
      query: { startDate: '2026-11-01', endDate: '2026-11-14', budgetMonth: '2026-11' },
    });
    assert.equal(engSummary.status, 200);
    assert.equal(engSummary.data.departmentAllocation.length, 1);
    assert.equal(engSummary.data.departmentAllocation[0].name, 'Engineering');
    assert.equal(engSummary.data.accountBalances.length, 0);

    // Denied endpoints for Client
    assert.equal((await callApi('GET', '/api/accounts', { token: clientEngToken })).status, 403);
    assert.equal((await callApi('GET', '/api/audit-logs', { token: clientEngToken })).status, 403);
    assert.equal((await callApi('GET', '/api/users', { token: clientEngToken })).status, 403);
  });

  await closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
