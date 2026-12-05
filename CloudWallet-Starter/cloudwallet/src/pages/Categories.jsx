import React, { useState } from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Cloud,
  Pencil,
  Plus,
  Tags,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';
import { formatMoney } from '../utils/format';

export default function Categories({ categories, currency, precision, isAdmin, onMutated }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    supports_cloud_service: false,
    is_active: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', description: '', supports_cloud_service: false, is_active: true });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setEditing(cat);
    setForm({
      name: cat.name,
      description: cat.description || '',
      supports_cloud_service: Boolean(cat.supports_cloud_service),
      is_active: cat.is_active,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Category name is required.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      if (editing) {
        await api.updateCategory(editing.id, { ...form, name: form.name.trim(), version: editing.version });
        setFeedback(`Updated category "${form.name.trim()}".`);
      } else {
        await api.createCategory({ ...form, name: form.name.trim() });
        setFeedback(`Created category "${form.name.trim()}".`);
      }
      setModalOpen(false);
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchiveOrDelete = async (cat) => {
    setError('');
    setFeedback('');
    try {
      if (cat.referenced_count > 0) {
        await api.archiveCategory(cat.id);
        setFeedback(`Archived "${cat.name}" while preserving transaction references.`);
      } else {
        await api.deleteCategory(cat.id);
        setFeedback(`Deleted unused category "${cat.name}".`);
      }
      onMutated();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <Tags size={13} aria-hidden="true" />
            <span>Expense Taxonomy &amp; Cloud Classification</span>
          </div>
          <h1>Expense Categories</h1>
          <p className="hero-subtitle">
            Organize company spending across cloud infrastructure, SaaS, marketing, payroll, and operations.
          </p>
        </div>

        <div className="hero-controls">
          {isAdmin && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={15} />
              Add Category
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

      <section className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Description</th>
                <th>Cloud Service Tagging</th>
                <th>Status</th>
                <th>Transactions</th>
                <th>Posted Spending</th>
                {isAdmin && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                    No expense categories found.
                  </td>
                </tr>
              ) : (
                categories.map((cat) => (
                  <tr key={cat.id} style={{ opacity: cat.is_active ? 1 : 0.65 }}>
                    <td><strong>{cat.name}</strong></td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>{cat.description || '—'}</td>
                    <td>
                      {cat.supports_cloud_service ? (
                        <span className="badge badge-info" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Cloud size={12} /> Compute / Storage / Queries
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '12.5px' }}>Optional</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${cat.is_active ? 'badge-good' : 'badge-warning'}`}>
                        {cat.is_active ? 'Active' : 'Archived'}
                      </span>
                    </td>
                    <td className="mono">{cat.transaction_count}</td>
                    <td className="mono">{formatMoney(cat.spending, precision, currency)}</td>
                    {isAdmin && (
                      <td>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button type="button" className="btn btn-sm" onClick={() => openEdit(cat)}>
                            <Pencil size={13} /> Edit
                          </button>
                          {(cat.is_active || cat.referenced_count === 0) && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => handleArchiveOrDelete(cat)}
                              title={cat.referenced_count > 0 ? 'Archive referenced category' : 'Delete unused category'}
                            >
                              {cat.referenced_count > 0 ? <Archive size={13} /> : <Trash2 size={13} />}
                              {cat.referenced_count > 0 ? 'Archive' : 'Delete'}
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Expense Category' : 'Add Expense Category'}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" form="cat-form" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Category'}
            </button>
          </>
        }
      >
        <form id="cat-form" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {error && <div style={{ color: 'var(--accent-red)', fontSize: '13px' }} role="alert">{error}</div>}
          <label className="field-label">
            <span>Category Name *</span>
            <input
              type="text"
              className="input-control"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="field-label">
            <span>Description</span>
            <input
              type="text"
              className="input-control"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px' }}>
            <input
              type="checkbox"
              checked={form.supports_cloud_service}
              onChange={(e) => setForm({ ...form, supports_cloud_service: e.target.checked })}
            />
            <span>Cloud infrastructure category (supports Compute / Storage / Queries service tags)</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px' }}>
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            <span>Active category</span>
          </label>
        </form>
      </Modal>
    </>
  );
}
