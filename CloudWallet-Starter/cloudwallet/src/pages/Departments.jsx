import React, { useState } from 'react';
import {
  AlertCircle,
  Archive,
  Building2,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';
import { formatMoney } from '../utils/format';

export default function Departments({ departments, currency, precision, isAdmin, onMutated }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    manager_name: '',
    is_active: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', description: '', manager_name: '', is_active: true });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (dept) => {
    setEditing(dept);
    setForm({
      name: dept.name,
      description: dept.description || '',
      manager_name: dept.manager_name || '',
      is_active: dept.is_active,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Department name is required.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      if (editing) {
        await api.updateDepartment(editing.id, {
          ...form,
          name: form.name.trim(),
          version: editing.version,
        });
        setFeedback(`Updated department "${form.name.trim()}".`);
      } else {
        await api.createDepartment({ ...form, name: form.name.trim() });
        setFeedback(`Created department "${form.name.trim()}".`);
      }
      setModalOpen(false);
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchiveOrDelete = async (dept) => {
    setError('');
    setFeedback('');
    try {
      if (dept.referenced_count > 0) {
        await api.archiveDepartment(dept.id);
        setFeedback(`Archived "${dept.name}" while preserving transaction & budget references.`);
      } else {
        await api.deleteDepartment(dept.id);
        setFeedback(`Deleted unused department "${dept.name}".`);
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
            <Building2 size={13} aria-hidden="true" />
            <span>Organization Cost Centers</span>
          </div>
          <h1>Departments</h1>
          <p className="hero-subtitle">
            Create and manage departments, assign managers, and monitor spending against monthly department budgets.
          </p>
        </div>

        <div className="hero-controls">
          {isAdmin && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={15} />
              Add Department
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

      {departments.length === 0 ? (
        <section className="card" style={{ textAlign: 'center', padding: '40px' }}>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '12px' }}>No departments configured yet.</p>
          {isAdmin && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={15} /> Create First Department
            </button>
          )}
        </section>
      ) : (
        <section className="grid-3">
          {departments.map((dept) => {
            const hasBudget = dept.budget !== null && dept.budget !== undefined;
            const remaining = hasBudget ? dept.budget - dept.spending : null;
            return (
              <article key={dept.id} className="card" style={{ opacity: dept.is_active ? 1 : 0.68 }}>
                <div className="card-header" style={{ marginBottom: '10px' }}>
                  <div>
                    <h3 className="card-title">{dept.name}</h3>
                    <p className="card-subtitle">
                      Manager: <strong>{dept.manager_name || 'Unassigned'}</strong>
                    </p>
                  </div>
                  <span className={`badge ${dept.is_active ? 'badge-good' : 'badge-warning'}`}>
                    {dept.is_active ? 'Active' : 'Archived'}
                  </span>
                </div>

                {dept.description && (
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
                    {dept.description}
                  </p>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '10px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', fontSize: '12.5px' }}>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>Posted Spending</div>
                    <div className="mono" style={{ fontWeight: 700, fontSize: '15px', color: 'var(--accent-gold)' }}>
                      {formatMoney(dept.spending, precision, currency)}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>Transactions</div>
                    <div className="mono" style={{ fontWeight: 700, fontSize: '15px' }}>
                      {dept.transaction_count}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>Monthly Budget</div>
                    <div className="mono">
                      {hasBudget ? formatMoney(dept.budget, precision, currency) : 'Not set'}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)' }}>Remaining</div>
                    <div
                      className="mono"
                      style={{ color: remaining !== null && remaining < 0 ? 'var(--accent-red)' : 'var(--accent-green)' }}
                    >
                      {remaining !== null ? formatMoney(remaining, precision, currency) : '—'}
                    </div>
                  </div>
                </div>

                {isAdmin && (
                  <div style={{ display: 'flex', gap: '8px', marginTop: '14px', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-sm" onClick={() => openEdit(dept)}>
                      <Pencil size={13} /> Edit
                    </button>
                    {(dept.is_active || dept.referenced_count === 0) && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleArchiveOrDelete(dept)}
                        title={dept.referenced_count > 0 ? 'Archive department (preserves history)' : 'Delete unused department'}
                      >
                        {dept.referenced_count > 0 ? <Archive size={13} /> : <Trash2 size={13} />}
                        {dept.referenced_count > 0 ? 'Archive' : 'Delete'}
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Department' : 'Add Department'}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" form="dept-form" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Department'}
            </button>
          </>
        }
      >
        <form id="dept-form" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {error && <div style={{ color: 'var(--accent-red)', fontSize: '13px' }} role="alert">{error}</div>}
          <label className="field-label">
            <span>Department Name *</span>
            <input
              type="text"
              className="input-control"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Engineering"
            />
          </label>
          <label className="field-label">
            <span>Manager Name</span>
            <input
              type="text"
              className="input-control"
              value={form.manager_name}
              onChange={(e) => setForm({ ...form, manager_name: e.target.value })}
              placeholder="e.g., Maya Lin"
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
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            <span>Active department</span>
          </label>
        </form>
      </Modal>
    </>
  );
}
