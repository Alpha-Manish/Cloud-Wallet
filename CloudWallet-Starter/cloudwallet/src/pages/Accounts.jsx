import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Landmark,
  Plus,
  Pencil,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';
import { formatMoney } from '../utils/format';

const ACCOUNT_TYPES = ['Bank', 'Cash', 'Cloud Budget', 'Corporate Card', 'Other'];

export default function Accounts({ accounts, currency, precision, isAdmin: canManageAccounts, onMutated }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    account_type: 'Bank',
    opening_balance: '0',
    parent_account_id: '',
    is_active: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', account_type: 'Bank', opening_balance: '0', parent_account_id: '', is_active: true });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (acct) => {
    setEditing(acct);
    setForm({
      name: acct.name,
      account_type: acct.account_type,
      opening_balance: String(acct.opening_balance),
      parent_account_id: acct.parent_account_id || '',
      is_active: acct.is_active,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Account name is required.');
      return;
    }
    const opening = Number(form.opening_balance);
    if (!Number.isFinite(opening)) {
      setError('Opening balance must be a valid number.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      if (editing) {
        await api.updateAccount(editing.id, {
          name: form.name.trim(),
          account_type: form.account_type,
          opening_balance: opening,
          parent_account_id: form.parent_account_id || null,
          is_active: form.is_active,
          version: editing.version,
        });
        setFeedback(`Updated account "${form.name.trim()}".`);
      } else {
        await api.createAccount({
          name: form.name.trim(),
          account_type: form.account_type,
          opening_balance: opening,
          parent_account_id: form.parent_account_id || null,
          is_active: form.is_active,
        });
        setFeedback(`Created account "${form.name.trim()}".`);
      }
      setModalOpen(false);
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchiveOrDelete = async (acct) => {
    setError('');
    setFeedback('');
    try {
      if (acct.referenced_count > 0) {
        await api.archiveAccount(acct.id);
        setFeedback(`Archived "${acct.name}" while preserving transaction history.`);
      } else {
        await api.deleteAccount(acct.id);
        setFeedback(`Deleted unused account "${acct.name}".`);
      }
      onMutated();
    } catch (err) {
      setError(err.message);
    }
  };

  const totalBalance = accounts
    .filter((a) => a.is_active)
    .reduce((sum, a) => sum + Number(a.current_balance || 0), 0);

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <Landmark size={13} aria-hidden="true" />
            <span>Manual Ledger · Funding Sources</span>
          </div>
          <h1>Financial Accounts</h1>
          <p className="hero-subtitle">
            Manage company bank, cash, and cloud budget accounts. Balances are derived from opening balance + posted incoming funds − posted expenses.
          </p>
        </div>

        <div className="hero-controls">
          <div className="badge badge-info">
            Active Total: <strong className="mono">{formatMoney(totalBalance, precision, currency)}</strong>
          </div>
          {canManageAccounts && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={15} />
              Add Account / Subaccount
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

      {error && !modalOpen && (
        <div className="card" style={{ borderColor: 'var(--accent-red)', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '8px' }} role="alert">
          <AlertCircle size={16} color="var(--accent-red)" />
          <span style={{ fontSize: '13.5px', color: 'var(--accent-red)' }}>{error}</span>
        </div>
      )}

      <section className="card" style={{ padding: '14px 18px' }}>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
          <strong>Source notice:</strong> Financial accounts are manually maintained records in this MVP. Budget allocations are planning targets and do not move money between accounts.
        </p>
      </section>

      {accounts.length === 0 ? (
        <section className="card" style={{ textAlign: 'center', padding: '40px' }}>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '12px' }}>No financial accounts configured yet.</p>
          {canManageAccounts && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={15} /> Create First Account
            </button>
          )}
        </section>
      ) : (
        <section className="grid-3">
          {accounts.map((acct) => (
            <article key={acct.id} className="card" style={{ opacity: acct.is_active ? 1 : 0.7 }}>
              <div className="card-header" style={{ marginBottom: '12px' }}>
                <div>
                  <h3 className="card-title">{acct.name}</h3>
                  <p className="card-subtitle">
                    {acct.account_type} · <span className="mono">{acct.source_label || 'Manual Ledger'}</span>
                    {acct.parent_account_name && (
                      <span> · Subaccount of <strong>{acct.parent_account_name}</strong></span>
                    )}
                  </p>
                </div>
                <span className={`badge ${acct.is_active ? 'badge-good' : 'badge-warning'}`}>
                  {acct.is_active ? 'Active' : 'Archived'}
                </span>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Current Balance</div>
                <div className="mono" style={{ fontSize: '24px', fontWeight: 700, color: 'var(--accent-gold)' }}>
                  {formatMoney(acct.current_balance, precision, currency)}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', padding: '10px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', fontSize: '12px' }}>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Opening</div>
                  <div className="mono">{formatMoney(acct.opening_balance, precision, currency)}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Incoming</div>
                  <div className="mono" style={{ color: 'var(--accent-green)' }}>+{formatMoney(acct.total_incoming, precision, currency)}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)' }}>Expenses</div>
                  <div className="mono" style={{ color: 'var(--accent-red)' }}>-{formatMoney(acct.total_expenses, precision, currency)}</div>
                </div>
              </div>

              {canManageAccounts && (
                <div style={{ display: 'flex', gap: '8px', marginTop: '14px', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-sm" onClick={() => openEdit(acct)}>
                    <Pencil size={13} /> Edit
                  </button>
                  {(acct.is_active || acct.referenced_count === 0) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleArchiveOrDelete(acct)}
                      title={acct.referenced_count > 0 ? 'Archive account (referenced by transactions)' : 'Delete unused account'}
                    >
                      {acct.referenced_count > 0 ? <Archive size={13} /> : <Trash2 size={13} />}
                      {acct.referenced_count > 0 ? 'Archive' : 'Delete'}
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Financial Account' : 'Add Financial Account'}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="account-form" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Account'}
            </button>
          </>
        }
      >
        <form id="account-form" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {error && (
            <div style={{ color: 'var(--accent-red)', fontSize: '13px' }} role="alert">{error}</div>
          )}
          <label className="field-label">
            <span>Account Name *</span>
            <input
              type="text"
              className="input-control"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Operating Bank Account"
            />
          </label>
          <label className="field-label">
            <span>Account Type *</span>
            <select
              className="select-control"
              value={form.account_type}
              onChange={(e) => setForm({ ...form, account_type: e.target.value })}
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            <span>Parent Account (Optional — leave blank for top-level account)</span>
            <select
              className="select-control"
              value={form.parent_account_id}
              onChange={(e) => setForm({ ...form, parent_account_id: e.target.value })}
            >
              <option value="">None (Top-level account)</option>
              {accounts
                .filter((a) => !a.parent_account_id && a.id !== editing?.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.account_type})</option>
                ))}
            </select>
          </label>
          <label className="field-label">
            <span>Opening Balance ({currency}) *</span>
            <input
              type="number"
              step="0.01"
              className="input-control mono"
              required
              value={form.opening_balance}
              onChange={(e) => setForm({ ...form, opening_balance: e.target.value })}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px' }}>
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            <span>Active account</span>
          </label>
        </form>
      </Modal>
    </>
  );
}
