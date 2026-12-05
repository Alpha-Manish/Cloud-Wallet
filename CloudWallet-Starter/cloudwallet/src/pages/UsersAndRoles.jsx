import React, { useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Pencil,
  Plus,
  Shield,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';

const ROLES = [
  { value: 'owner', label: 'Owner / CEO' },
  { value: 'cfo', label: 'CFO' },
  { value: 'client', label: 'User / Client' },
];

export default function UsersAndRoles({
  users,
  clients,
  departments,
  currentUser,
  onMutated,
}) {
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [userForm, setUserForm] = useState({
    email: '',
    display_name: '',
    title: '',
    role: 'client',
    password: '',
    is_active: true,
    department_ids: [],
    client_id: '',
  });

  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [clientForm, setClientForm] = useState({
    name: '',
    contact_email: '',
    notes: '',
    is_active: true,
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const openCreateUser = () => {
    setEditingUser(null);
    setUserForm({
      email: '',
      display_name: '',
      title: '',
      role: 'client',
      password: '',
      is_active: true,
      department_ids: [],
      client_id: '',
    });
    setError('');
    setUserModalOpen(true);
  };

  const openEditUser = (u) => {
    setEditingUser(u);
    setUserForm({
      email: u.email,
      display_name: u.display_name,
      title: u.title || '',
      role: u.role,
      password: '',
      is_active: u.is_active,
      department_ids: (u.assignments || []).map((a) => a.department_id),
      client_id: (u.assignments || []).find((a) => a.client_id)?.client_id || '',
    });
    setError('');
    setUserModalOpen(true);
  };

  const toggleDept = (deptId) => {
    setUserForm((prev) => {
      const exists = prev.department_ids.includes(deptId);
      return {
        ...prev,
        department_ids: exists
          ? prev.department_ids.filter((id) => id !== deptId)
          : [...prev.department_ids, deptId],
      };
    });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      if (editingUser) {
        await api.updateUser(editingUser.id, {
          display_name: userForm.display_name.trim(),
          title: userForm.title.trim(),
          role: userForm.role,
          is_active: userForm.is_active,
          department_ids: userForm.department_ids,
          client_id: userForm.client_id || null,
        });
        setFeedback(`Updated user ${editingUser.email} (Role: ${userForm.role.toUpperCase()}).`);
      } else {
        await api.createUser({
          email: userForm.email.trim(),
          display_name: userForm.display_name.trim(),
          title: userForm.title.trim(),
          role: userForm.role,
          password: userForm.password,
          department_ids: userForm.department_ids,
          client_id: userForm.client_id || null,
        });
        setFeedback(`Created user ${userForm.email.trim()} with role ${userForm.role.toUpperCase()}.`);
      }
      setUserModalOpen(false);
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const openCreateClient = () => {
    setEditingClient(null);
    setClientForm({ name: '', contact_email: '', notes: '', is_active: true });
    setError('');
    setClientModalOpen(true);
  };

  const openEditClient = (cl) => {
    setEditingClient(cl);
    setClientForm({
      name: cl.name,
      contact_email: cl.contact_email || '',
      notes: cl.notes || '',
      is_active: cl.is_active,
    });
    setError('');
    setClientModalOpen(true);
  };

  const handleSaveClient = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      if (editingClient) {
        await api.updateClient(editingClient.id, clientForm);
        setFeedback(`Updated client "${clientForm.name.trim()}".`);
      } else {
        await api.createClient(clientForm);
        setFeedback(`Created client "${clientForm.name.trim()}".`);
      }
      setClientModalOpen(false);
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <Shield size={13} aria-hidden="true" />
            <span>Owner-Only Governance · RBAC &amp; Client Scoping</span>
          </div>
          <h1>Users, Roles &amp; Clients</h1>
          <p className="hero-subtitle">
            Create users, assign Owner / CFO / Client roles, and scope client access to specific departments and client entities.
          </p>
        </div>

        <div className="hero-controls">
          <button type="button" className="btn" onClick={openCreateClient}>
            <Plus size={15} /> Add Client
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreateUser}>
            <Plus size={15} /> Add User
          </button>
        </div>
      </section>

      {feedback && (
        <div className="card" style={{ borderColor: 'var(--accent-green)', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '8px' }} role="status">
          <CheckCircle2 size={16} color="var(--accent-green)" />
          <span style={{ fontSize: '13.5px' }}>{feedback}</span>
        </div>
      )}

      {error && !userModalOpen && !clientModalOpen && (
        <div className="card" style={{ borderColor: 'var(--accent-red)', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '8px' }} role="alert">
          <AlertCircle size={16} color="var(--accent-red)" />
          <span style={{ fontSize: '13.5px', color: 'var(--accent-red)' }}>{error}</span>
        </div>
      )}

      {/* Users & Role Assignments Table */}
      <section className="card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Users size={18} color="var(--accent-gold)" />
            <div>
              <h3 className="card-title">Company Users &amp; Roles</h3>
              <p className="card-subtitle">All role and assignment changes are logged in the Activity Log</p>
            </div>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Email</th>
                <th>Role</th>
                <th>Assigned Departments / Client</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} style={{ opacity: u.is_active ? 1 : 0.65 }}>
                  <td>
                    <strong>{u.display_name}</strong>
                    {u.id === currentUser?.memberId && (
                      <span className="badge badge-info" style={{ marginLeft: '6px' }}>You</span>
                    )}
                    {u.title && <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{u.title}</div>}
                  </td>
                  <td className="mono" style={{ fontSize: '12.5px' }}>{u.email}</td>
                  <td>
                    <span className={`badge ${u.role === 'owner' ? 'badge-warning' : u.role === 'cfo' ? 'badge-info' : 'badge-good'}`}>
                      {u.role.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ fontSize: '12.5px' }}>
                    {u.role !== 'client' ? (
                      <span style={{ color: 'var(--text-muted)' }}>Company-wide</span>
                    ) : u.assignments?.length > 0 ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {u.assignments.map((a) => (
                          <span key={a.department_id} className="badge badge-info">
                            {a.department_name}{a.client_name ? ` (${a.client_name})` : ''}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: 'var(--accent-orange)' }}>No departments assigned</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${u.is_active ? 'badge-good' : 'badge-danger'}`}>
                      {u.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <button type="button" className="btn btn-sm" onClick={() => openEditUser(u)}>
                      <Pencil size={13} /> Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Clients Table */}
      <section className="card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Briefcase size={18} color="var(--accent-blue)" />
            <div>
              <h3 className="card-title">Clients</h3>
              <p className="card-subtitle">Managed by Owner; used to isolate client portals</p>
            </div>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Client Name</th>
                <th>Contact Email</th>
                <th>Notes</th>
                <th>Assigned Users</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {clients.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '20px', color: 'var(--text-secondary)' }}>
                    No clients created yet.
                  </td>
                </tr>
              ) : (
                clients.map((cl) => (
                  <tr key={cl.id} style={{ opacity: cl.is_active ? 1 : 0.65 }}>
                    <td><strong>{cl.name}</strong></td>
                    <td className="mono" style={{ fontSize: '12.5px' }}>{cl.contact_email || '—'}</td>
                    <td style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{cl.notes || '—'}</td>
                    <td className="mono">{cl.member_count ?? 0}</td>
                    <td>
                      <span className={`badge ${cl.is_active ? 'badge-good' : 'badge-warning'}`}>
                        {cl.is_active ? 'Active' : 'Archived'}
                      </span>
                    </td>
                    <td>
                      <button type="button" className="btn btn-sm" onClick={() => openEditClient(cl)}>
                        <Pencil size={13} /> Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* User Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? `Edit User: ${editingUser.email}` : 'Create New User'}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setUserModalOpen(false)}>Cancel</button>
            <button type="submit" form="user-form" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save User'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleSaveUser} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {error && <div style={{ color: 'var(--accent-red)', fontSize: '13px' }} role="alert">{error}</div>}
          {!editingUser && (
            <label className="field-label">
              <span>Email *</span>
              <input
                type="email"
                className="input-control"
                required
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              />
            </label>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label className="field-label">
              <span>Display Name *</span>
              <input
                type="text"
                className="input-control"
                required
                value={userForm.display_name}
                onChange={(e) => setUserForm({ ...userForm, display_name: e.target.value })}
              />
            </label>
            <label className="field-label">
              <span>Role *</span>
              <select
                className="select-control"
                value={userForm.role}
                onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
              >
                {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </label>
          </div>
          <label className="field-label">
            <span>Title</span>
            <input
              type="text"
              className="input-control"
              value={userForm.title}
              onChange={(e) => setUserForm({ ...userForm, title: e.target.value })}
              placeholder="e.g., VP of Finance"
            />
          </label>
          {!editingUser && (
            <label className="field-label">
              <span>Initial Password (min 8 chars) *</span>
              <input
                type="password"
                className="input-control"
                required
                minLength={8}
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
              />
            </label>
          )}

          {userForm.role === 'client' && (
            <>
              <label className="field-label">
                <span>Assigned Client Entity</span>
                <select
                  className="select-control"
                  value={userForm.client_id}
                  onChange={(e) => setUserForm({ ...userForm, client_id: e.target.value })}
                >
                  <option value="">None</option>
                  {clients.filter((c) => c.is_active).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>

              <div className="field-label">
                <span>Assigned Departments (Client Scope)</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', padding: '8px', borderRadius: '8px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
                  {departments.map((d) => (
                    <label key={d.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                      <input
                        type="checkbox"
                        checked={userForm.department_ids.includes(d.id)}
                        onChange={() => toggleDept(d.id)}
                      />
                      {d.name}
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          {editingUser && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px' }}>
              <input
                type="checkbox"
                checked={userForm.is_active}
                onChange={(e) => setUserForm({ ...userForm, is_active: e.target.checked })}
              />
              <span>Active account</span>
            </label>
          )}
        </form>
      </Modal>

      {/* Client Modal */}
      <Modal
        open={clientModalOpen}
        onClose={() => setClientModalOpen(false)}
        title={editingClient ? 'Edit Client' : 'Add Client'}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setClientModalOpen(false)}>Cancel</button>
            <button type="submit" form="client-form" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Client'}
            </button>
          </>
        }
      >
        <form id="client-form" onSubmit={handleSaveClient} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {error && <div style={{ color: 'var(--accent-red)', fontSize: '13px' }} role="alert">{error}</div>}
          <label className="field-label">
            <span>Client Name *</span>
            <input
              type="text"
              className="input-control"
              required
              value={clientForm.name}
              onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
            />
          </label>
          <label className="field-label">
            <span>Contact Email</span>
            <input
              type="email"
              className="input-control"
              value={clientForm.contact_email}
              onChange={(e) => setClientForm({ ...clientForm, contact_email: e.target.value })}
            />
          </label>
          <label className="field-label">
            <span>Notes</span>
            <input
              type="text"
              className="input-control"
              value={clientForm.notes}
              onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })}
            />
          </label>
          {editingClient && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px' }}>
              <input
                type="checkbox"
                checked={clientForm.is_active}
                onChange={(e) => setClientForm({ ...clientForm, is_active: e.target.checked })}
              />
              <span>Active client</span>
            </label>
          )}
        </form>
      </Modal>
    </>
  );
}
