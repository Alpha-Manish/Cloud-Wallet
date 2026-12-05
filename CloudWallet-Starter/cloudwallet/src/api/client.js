const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');

const TOKEN_KEY = 'cw_session_token';

export function getSessionToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setSessionToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path, { method = 'GET', body, query, headers = {}, skipAuth = false } = {}) {
  const url = new URL(`${API_BASE}${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const reqHeaders = {
    'Content-Type': 'application/json',
    ...headers,
  };

  if (!skipAuth) {
    const token = getSessionToken();
    if (token) {
      reqHeaders.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(url.toString(), {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!res.ok) {
    if (res.status === 401 && !skipAuth) {
      setSessionToken('');
    }
    const err = new Error(parsed?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = parsed?.code;
    throw err;
  }
  return parsed;
}

export const api = {
  login: (email, password) =>
    request('/api/auth/login', { method: 'POST', body: { email, password }, skipAuth: true }),
  register: (display_name, email, password) =>
    request('/api/auth/register', { method: 'POST', body: { display_name, email, password }, skipAuth: true }),

  getMe: () => request('/api/me'),
  getCompany: () => request('/api/company'),
  updateCompany: (data) => request('/api/company', { method: 'PUT', body: data }),
  migrateCurrency: (data) => request('/api/company/migrate-currency', { method: 'POST', body: data }),

  getUsers: () => request('/api/users'),
  createUser: (data) => request('/api/users', { method: 'POST', body: data }),
  updateUser: (id, data) => request(`/api/users/${id}`, { method: 'PUT', body: data }),

  getClients: () => request('/api/clients'),
  createClient: (data) => request('/api/clients', { method: 'POST', body: data }),
  updateClient: (id, data) => request(`/api/clients/${id}`, { method: 'PUT', body: data }),

  getDepartments: (month) => request('/api/departments', { query: { month } }),
  createDepartment: (data) => request('/api/departments', { method: 'POST', body: data }),
  updateDepartment: (id, data) => request(`/api/departments/${id}`, { method: 'PUT', body: data }),
  archiveDepartment: (id) => request(`/api/departments/${id}/archive`, { method: 'POST' }),
  deleteDepartment: (id) => request(`/api/departments/${id}`, { method: 'DELETE' }),

  getCategories: () => request('/api/categories'),
  createCategory: (data) => request('/api/categories', { method: 'POST', body: data }),
  updateCategory: (id, data) => request(`/api/categories/${id}`, { method: 'PUT', body: data }),
  archiveCategory: (id) => request(`/api/categories/${id}/archive`, { method: 'POST' }),
  deleteCategory: (id) => request(`/api/categories/${id}`, { method: 'DELETE' }),

  getAccounts: () => request('/api/accounts'),
  createAccount: (data) => request('/api/accounts', { method: 'POST', body: data }),
  updateAccount: (id, data) => request(`/api/accounts/${id}`, { method: 'PUT', body: data }),
  archiveAccount: (id) => request(`/api/accounts/${id}/archive`, { method: 'POST' }),
  deleteAccount: (id) => request(`/api/accounts/${id}`, { method: 'DELETE' }),

  getTransactions: (query) => request('/api/transactions', { query }),
  createTransaction: (data, idempotencyKey) =>
    request('/api/transactions', {
      method: 'POST',
      body: data,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    }),
  updateTransaction: (id, data) => request(`/api/transactions/${id}`, { method: 'PUT', body: data }),
  voidTransaction: (id, reason, version) =>
    request(`/api/transactions/${id}/void`, { method: 'POST', body: { reason, version } }),
  deleteTransaction: (id) => request(`/api/transactions/${id}`, { method: 'DELETE' }),
  downloadTransactionsCsv: async (query) => {
    const url = new URL(`${API_BASE}/api/transactions/export`);
    for (const [k, v] of Object.entries(query || {})) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    const headers = {};
    const token = getSessionToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url.toString(), { headers });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    return res.text();
  },

  getBudgets: (month) => request('/api/budgets', { query: { month } }),
  upsertBudget: (data) => request('/api/budgets', { method: 'PUT', body: data }),

  getAnalyticsSummary: (query) => request('/api/analytics/summary', { query }),
  getAuditLogs: (query) => request('/api/audit-logs', { query }),

  getSyntheticReconciliation: () => request('/api/import/synthetic/reconciliation'),
  runSyntheticImport: () => request('/api/import/synthetic', { method: 'POST' }),
};
