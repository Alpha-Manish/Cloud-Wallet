import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';
import { formatDateTime, formatMoney } from '../utils/format';

const CLOUD_SERVICES = ['', 'Compute', 'Storage', 'Queries', 'Other'];

export default function Transactions({
  accounts,
  departments,
  categories,
  currency,
  timezone,
  precision,
  isAdmin,
  invalidationTick,
  onMutated,
}) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [filters, setFilters] = useState({
    search: '',
    startDate: '',
    endDate: '',
    departmentId: '',
    accountId: '',
    categoryId: '',
    type: '',
    status: '',
    source: '',
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Add/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [form, setForm] = useState({
    transaction_date: new Date().toISOString().slice(0, 10),
    type: 'expense',
    account_id: '',
    department_id: '',
    category_id: '',
    cloud_service: '',
    amount: '',
    description: '',
    reference_number: '',
    status: 'posted',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Void / Delete Confirmation Modal
  const [removeTarget, setRemoveTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('');
  const [removeError, setRemoveError] = useState('');
  const [removing, setRemoving] = useState(false);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getTransactions({ ...filters, page, pageSize });
      setItems(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize, invalidationTick]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const activeAccounts = accounts.filter((a) => a.is_active);
  const activeDepartments = departments.filter((d) => d.is_active);
  const activeCategories = categories.filter((c) => c.is_active);

  const openCreate = () => {
    setEditing(null);
    setIdempotencyKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `tx-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
    setForm({
      transaction_date: new Date().toISOString().slice(0, 10),
      type: 'expense',
      account_id: activeAccounts[0]?.id || '',
      department_id: activeDepartments[0]?.id || '',
      category_id: activeCategories[0]?.id || '',
      cloud_service: '',
      amount: '',
      description: '',
      reference_number: '',
      status: 'posted',
    });
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (tx) => {
    setEditing(tx);
    setForm({
      transaction_date: tx.transaction_date,
      type: tx.type,
      account_id: tx.account_id,
      department_id: tx.department_id || '',
      category_id: tx.category_id || '',
      cloud_service: tx.cloud_service || '',
      amount: String(tx.amount),
      description: tx.description || '',
      reference_number: tx.reference_number || '',
      status: tx.status === 'draft' ? 'draft' : 'posted',
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const numericAmount = Number(form.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Amount must be a positive number.');
      return;
    }
    if (!form.account_id) {
      setFormError('Financial account is required.');
      return;
    }
    if (form.type === 'expense' && (!form.department_id || !form.category_id)) {
      setFormError('Department and Expense Category are required for expenses.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const payload = {
        ...form,
        amount: numericAmount,
        department_id: form.department_id || null,
        category_id: form.category_id || null,
        cloud_service: form.type === 'expense' && form.cloud_service ? form.cloud_service : null,
      };
      if (editing) {
        await api.updateTransaction(editing.id, { ...payload, version: editing.version });
        setFeedback(`Updated transaction ${editing.id.slice(0, 8)}.`);
      } else {
        await api.createTransaction(payload, idempotencyKey);
        setFeedback(`Saved ${form.status} ${form.type.replace('_', ' ')} transaction.`);
      }
      setFormOpen(false);
      onMutated();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRemove = async (e) => {
    e.preventDefault();
    if (!removeTarget) return;
    setRemoving(true);
    setRemoveError('');
    try {
      if (removeTarget.status === 'draft') {
        await api.deleteTransaction(removeTarget.id);
        setFeedback(`Deleted draft transaction ${removeTarget.id.slice(0, 8)}.`);
      } else {
        if (!voidReason.trim()) {
          setRemoveError('A void reason is required to preserve audit history.');
          setRemoving(false);
          return;
        }
        await api.voidTransaction(removeTarget.id, voidReason.trim(), removeTarget.version);
        setFeedback(`Voided transaction ${removeTarget.id.slice(0, 8)} (excluded from balances & analytics).`);
      }
      setRemoveTarget(null);
      setVoidReason('');
      onMutated();
    } catch (err) {
      setRemoveError(err.message);
    } finally {
      setRemoving(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await api.downloadTransactionsCsv(filters);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cloudwallet-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <Receipt size={13} aria-hidden="true" />
            <span>Financial Ledger &amp; Cloud Billing</span>
          </div>
          <h1>Transactions</h1>
          <p className="hero-subtitle">
            Record incoming funds and expenses. Posted transactions automatically update account balances and analytics; voided records are preserved for audit.
          </p>
        </div>

        <div className="hero-controls">
          <button type="button" className="btn" onClick={handleExportCsv}>
            <Download size={15} />
            Export CSV
          </button>
          {isAdmin && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={15} />
              Add Transaction
            </button>
          )}
        </div>
      </section>

      {feedback && (
        <div className="card" style={{ borderColor: 'var(--accent-green)', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '8px' }} role="status">
          <CheckCircle2 size={16} color="var(--accent-green)" />
          <span style={{ fontSize: '13.5px' }}>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="card" style={{ borderColor: 'var(--accent-red)', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '8px' }} role="alert">
          <AlertCircle size={16} color="var(--accent-red)" />
          <span style={{ fontSize: '13.5px', color: 'var(--accent-red)' }}>{error}</span>
        </div>
      )}

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
          <label className="field-label">
            <span>Search</span>
            <div style={{ position: 'relative' }}>
              <input
                type="search"
                className="input-control"
                placeholder="ID, ref, description..."
                value={filters.search}
                onChange={(e) => updateFilter('search', e.target.value)}
              />
            </div>
          </label>
          <label className="field-label">
            <span>From Date</span>
            <input type="date" className="input-control" value={filters.startDate} onChange={(e) => updateFilter('startDate', e.target.value)} />
          </label>
          <label className="field-label">
            <span>To Date</span>
            <input type="date" className="input-control" value={filters.endDate} onChange={(e) => updateFilter('endDate', e.target.value)} />
          </label>
          <label className="field-label">
            <span>Type</span>
            <select className="select-control" value={filters.type} onChange={(e) => updateFilter('type', e.target.value)}>
              <option value="">All types</option>
              <option value="expense">Expense</option>
              <option value="incoming_funds">Incoming Funds</option>
            </select>
          </label>
          {accounts.length > 0 && (
            <label className="field-label">
              <span>Account</span>
              <select className="select-control" value={filters.accountId} onChange={(e) => updateFilter('accountId', e.target.value)}>
                <option value="">All accounts</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
          <label className="field-label">
            <span>Department</span>
            <select className="select-control" value={filters.departmentId} onChange={(e) => updateFilter('departmentId', e.target.value)}>
              <option value="">All departments</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <label className="field-label">
            <span>Category</span>
            <select className="select-control" value={filters.categoryId} onChange={(e) => updateFilter('categoryId', e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="field-label">
            <span>Status</span>
            <select className="select-control" value={filters.status} onChange={(e) => updateFilter('status', e.target.value)}>
              <option value="">All statuses</option>
              <option value="posted">Posted</option>
              <option value="draft">Draft</option>
              <option value="voided">Voided</option>
            </select>
          </label>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>ID / Ref</th>
                <th>Type</th>
                <th>Account</th>
                <th>Department / Category</th>
                <th>Cloud Svc</th>
                <th>Amount ({currency})</th>
                <th>Source</th>
                <th>Status</th>
                <th>Timestamps</th>
                {isAdmin && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={isAdmin ? 11 : 10} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                    Loading transactions...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 11 : 10} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                    No transactions match the current filters.
                  </td>
                </tr>
              ) : (
                items.map((tx) => (
                  <tr key={tx.id} style={{ opacity: tx.status === 'voided' ? 0.55 : 1 }}>
                    <td className="mono">{tx.transaction_date}</td>
                    <td>
                      <div className="mono" style={{ fontSize: '12px' }} title={tx.id}>{tx.id.slice(0, 8)}</div>
                      {tx.reference_number && (
                        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Ref: {tx.reference_number}</div>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${tx.type === 'incoming_funds' ? 'badge-good' : 'badge-info'}`}>
                        {tx.type === 'incoming_funds' ? 'Incoming' : 'Expense'}
                      </span>
                    </td>
                    <td>{tx.account_name}</td>
                    <td>
                      <div>{tx.department_name || '—'}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{tx.category_name || '—'}</div>
                      {tx.description && (
                        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', maxInlineSize: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={tx.description}>
                          {tx.description}
                        </div>
                      )}
                    </td>
                    <td>{tx.cloud_service || '—'}</td>
                    <td className="mono" style={{ fontWeight: 600, color: tx.type === 'incoming_funds' ? 'var(--accent-green)' : 'var(--text-main)' }}>
                      {tx.type === 'incoming_funds' ? '+' : '-'}{formatMoney(tx.amount, precision, currency)}
                    </td>
                    <td>
                      <span className={`badge ${tx.source === 'synthetic_import' ? 'badge-purple' : 'badge-info'}`}>
                        {tx.source === 'synthetic_import' ? 'Synthetic' : 'Manual'}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${tx.status === 'posted' ? 'badge-good' : tx.status === 'voided' ? 'badge-danger' : 'badge-warning'}`}>
                        {tx.status}
                      </span>
                      {tx.void_reason && (
                        <div style={{ fontSize: '11px', color: 'var(--accent-red)' }} title={`Voided by ${tx.voided_by}`}>
                          {tx.void_reason}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      <div>C: {formatDateTime(tx.created_at, timezone)}</div>
                      <div>U: {formatDateTime(tx.updated_at, timezone)}</div>
                    </td>
                    {isAdmin && (
                      <td>
                        {tx.status !== 'voided' ? (
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button type="button" className="btn btn-sm" onClick={() => openEdit(tx)} title="Edit transaction">
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setRemoveTarget(tx);
                                setVoidReason('');
                                setRemoveError('');
                              }}
                              title={tx.status === 'draft' ? 'Delete draft' : 'Void posted transaction'}
                            >
                              {tx.status === 'draft' ? <Trash2 size={13} /> : <Ban size={13} />}
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Locked</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', paddingTop: '6px' }}>
          <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            Showing {items.length} of {total} transactions (Page {page} of {totalPages})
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

      {/* Add / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Transaction' : 'Add Transaction'}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" form="tx-form" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Transaction'}
            </button>
          </>
        }
      >
        <form id="tx-form" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {formError && <div style={{ color: 'var(--accent-red)', fontSize: '13px' }} role="alert">{formError}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label className="field-label">
              <span>Date *</span>
              <input
                type="date"
                className="input-control"
                required
                value={form.transaction_date}
                onChange={(e) => setForm({ ...form, transaction_date: e.target.value })}
              />
            </label>
            <label className="field-label">
              <span>Type *</span>
              <select
                className="select-control"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="expense">Expense</option>
                <option value="incoming_funds">Incoming Funds</option>
              </select>
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label className="field-label">
              <span>Financial Account *</span>
              <select
                className="select-control"
                required
                value={form.account_id}
                onChange={(e) => setForm({ ...form, account_id: e.target.value })}
              >
                <option value="">Select account...</option>
                {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.account_type})</option>)}
              </select>
            </label>
            <label className="field-label">
              <span>Amount ({currency}) *</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="input-control mono"
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="0.00"
              />
            </label>
          </div>

          {form.type === 'expense' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <label className="field-label">
                <span>Department *</span>
                <select
                  className="select-control"
                  required
                  value={form.department_id}
                  onChange={(e) => setForm({ ...form, department_id: e.target.value })}
                >
                  <option value="">Select department...</option>
                  {activeDepartments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <label className="field-label">
                <span>Expense Category *</span>
                <select
                  className="select-control"
                  required
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                >
                  <option value="">Select category...</option>
                  {activeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            {form.type === 'expense' && (
              <label className="field-label">
                <span>Cloud Service (Optional)</span>
                <select
                  className="select-control"
                  value={form.cloud_service}
                  onChange={(e) => setForm({ ...form, cloud_service: e.target.value })}
                >
                  <option value="">None / General</option>
                  {CLOUD_SERVICES.filter(Boolean).map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            )}
            <label className="field-label">
              <span>Status *</span>
              <select
                className="select-control"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="posted">Posted (Affects balances &amp; analytics)</option>
                <option value="draft">Draft (Not yet posted)</option>
              </select>
            </label>
          </div>

          <label className="field-label">
            <span>Reference Number</span>
            <input
              type="text"
              className="input-control"
              value={form.reference_number}
              onChange={(e) => setForm({ ...form, reference_number: e.target.value })}
              placeholder="INV-2026-001"
            />
          </label>
          <label className="field-label">
            <span>Description</span>
            <input
              type="text"
              className="input-control"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Brief transaction memo"
            />
          </label>
        </form>
      </Modal>

      {/* Void / Delete Confirmation Modal */}
      <Modal
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        title={removeTarget?.status === 'draft' ? 'Delete Draft Transaction' : 'Void Posted Transaction'}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setRemoveTarget(null)}>Cancel</button>
            <button type="submit" form="remove-tx-form" className="btn btn-primary" disabled={removing}>
              {removing ? 'Processing...' : removeTarget?.status === 'draft' ? 'Delete Draft' : 'Confirm Void'}
            </button>
          </>
        }
      >
        <form id="remove-tx-form" onSubmit={handleConfirmRemove} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {removeError && <div style={{ color: 'var(--accent-red)', fontSize: '13px' }} role="alert">{removeError}</div>}
          {removeTarget?.status === 'draft' ? (
            <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)' }}>
              Permanently delete draft transaction <strong className="mono">{removeTarget.id.slice(0, 8)}</strong> ({formatMoney(removeTarget.amount, precision, currency)})?
            </p>
          ) : (
            <>
              <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)' }}>
                Posted transactions are never hard-deleted. Voiding <strong className="mono">{removeTarget?.id.slice(0, 8)}</strong> ({formatMoney(removeTarget?.amount, precision, currency)}) excludes it from balances and analytics while preserving the audit trail.
              </p>
              <label className="field-label">
                <span>Reason for Voiding *</span>
                <input
                  type="text"
                  className="input-control"
                  required
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="e.g., Duplicate entry or refunded charge"
                />
              </label>
            </>
          )}
        </form>
      </Modal>
    </>
  );
}
