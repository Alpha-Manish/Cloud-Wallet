import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, History } from 'lucide-react';
import { api } from '../api/client';
import { formatDateTime } from '../utils/format';

export default function ActivityLog({ timezone, invalidationTick }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [recordType, setRecordType] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAuditLogs({ page, pageSize: 20, recordType, search });
      setItems(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, recordType, search, invalidationTick]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <History size={13} aria-hidden="true" />
            <span>Transactional Audit Trail</span>
          </div>
          <h1>Activity Log</h1>
          <p className="hero-subtitle">
            Every department, category, account, budget, company, and transaction change is committed atomically with its audit record.
          </p>
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <label className="field-label" style={{ minInlineSize: '200px', flex: 1 }}>
            <span>Search Activity</span>
            <input
              type="search"
              className="input-control"
              placeholder="User, record ID, description..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="field-label" style={{ minInlineSize: '180px' }}>
            <span>Record Type</span>
            <select
              className="select-control"
              value={recordType}
              onChange={(e) => {
                setRecordType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All record types</option>
              <option value="transaction">Transactions</option>
              <option value="financial_account">Accounts</option>
              <option value="department">Departments</option>
              <option value="expense_category">Expense Categories</option>
              <option value="budget">Budgets</option>
              <option value="company">Company Settings</option>
              <option value="import">Synthetic Import</option>
            </select>
          </label>
        </div>

        {error && (
          <div style={{ color: 'var(--accent-red)', fontSize: '13.5px' }} role="alert">{error}</div>
        )}

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Timestamp ({timezone})</th>
                <th>User</th>
                <th>Action</th>
                <th>Record Type</th>
                <th>Record ID</th>
                <th>Change Description</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                    Loading audit log...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                    No audit records found.
                  </td>
                </tr>
              ) : (
                items.map((log) => (
                  <tr key={log.id}>
                    <td className="mono" style={{ fontSize: '12px' }}>{formatDateTime(log.created_at, timezone)}</td>
                    <td>
                      <div><strong>{log.actor_name}</strong></div>
                      {log.actor_email && <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{log.actor_email}</div>}
                    </td>
                    <td>
                      <span className={`badge ${log.action === 'voided' || log.action === 'deleted' ? 'badge-danger' : log.action === 'archived' ? 'badge-warning' : 'badge-info'}`}>
                        {log.action}
                      </span>
                    </td>
                    <td className="mono" style={{ fontSize: '12px' }}>{log.record_type}</td>
                    <td className="mono" style={{ fontSize: '12px' }} title={log.record_id}>
                      {String(log.record_id).length > 12 ? `${String(log.record_id).slice(0, 8)}…` : log.record_id}
                    </td>
                    <td style={{ fontSize: '13px' }}>{log.description}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px' }}>
          <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            {total} audit entries (Page {page} of {totalPages})
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft size={14} /> Prev
            </button>
            <button type="button" className="btn btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
