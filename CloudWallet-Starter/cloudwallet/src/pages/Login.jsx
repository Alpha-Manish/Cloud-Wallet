import React, { useState } from 'react';
import { AlertCircle, Cloud, KeyRound, Lock, Mail, UserPlus } from 'lucide-react';
import { api, setSessionToken } from '../api/client';

const DEMO_ACCOUNTS = [
  {
    label: 'Owner / CEO',
    email: 'owner@cloudwallet.local',
    password: 'OwnerDemo123!',
    desc: 'Company settings, clients, departments, users & roles, read-only financial summary',
    tone: 'var(--accent-gold)',
  },
  {
    label: 'CFO',
    email: 'cfo@cloudwallet.local',
    password: 'CfoDemo123!',
    desc: 'Accounts, subaccounts, funding, expenses, voiding, budgets & financial reports',
    tone: 'var(--accent-blue)',
  },
  {
    label: 'Client (Engineering)',
    email: 'client.eng@cloudwallet.local',
    password: 'ClientDemo123!',
    desc: 'Scoped read-only portal for Engineering department & Acme Engineering client',
    tone: 'var(--accent-green)',
  },
  {
    label: 'Client (Marketing)',
    email: 'client.mkt@cloudwallet.local',
    password: 'ClientDemo123!',
    desc: 'Scoped read-only portal for Marketing department & Growth Marketing client',
    tone: 'var(--accent-purple)',
  },
];

export default function Login({ onAuthenticated }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register(displayName, email, password);
      setSessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (demo) => {
    setMode('login');
    setEmail(demo.email);
    setPassword(demo.password);
    setError('');
  };

  return (
    <div className="loading-shell" style={{ padding: '24px', minBlockSize: '100dvh' }}>
      <div style={{ maxInlineSize: '920px', inlineSize: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '22px', alignItems: 'start' }}>
        {/* Sign-in / Register Card */}
        <section className="card" style={{ padding: '28px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
            <div className="brand-logo">
              <Cloud size={22} />
            </div>
            <div>
              <h1 style={{ fontSize: '20px', lineHeight: 1.2 }}>CloudWallet</h1>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                Role-Based Expense &amp; FinOps Platform
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginBottom: '18px' }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'login' ? 'btn-primary' : ''}`}
              onClick={() => { setMode('login'); setError(''); }}
              style={{ flex: 1 }}
            >
              <KeyRound size={14} /> Sign In
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'register' ? 'btn-primary' : ''}`}
              onClick={() => { setMode('register'); setError(''); }}
              style={{ flex: 1 }}
            >
              <UserPlus size={14} /> Client Sign Up
            </button>
          </div>

          {error && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255, 92, 124, 0.1)', border: '1px solid var(--accent-red)', color: 'var(--accent-red)', fontSize: '13px', marginBottom: '14px' }} role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {mode === 'register' && (
              <label className="field-label">
                <span>Full Name *</span>
                <input
                  type="text"
                  className="input-control"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Alex Rivera"
                />
              </label>
            )}

            <label className="field-label">
              <span>Email Address *</span>
              <div style={{ position: 'relative' }}>
                <input
                  type="email"
                  className="input-control"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@cloudwallet.local"
                />
              </div>
            </label>

            <label className="field-label">
              <span>Password *</span>
              <input
                type="password"
                className="input-control"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </label>

            {mode === 'register' && (
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Public registration creates a standard <strong>User / Client</strong> account with read-only access. Only the Owner can assign Owner or CFO roles.
              </p>
            )}

            <button type="submit" className="btn btn-primary" disabled={loading} style={{ marginTop: '4px', justifyContent: 'center' }}>
              <Lock size={15} />
              {loading ? 'Authenticating…' : mode === 'login' ? 'Sign In to Dashboard' : 'Create Client Account'}
            </button>
          </form>
        </section>

        {/* Demo Accounts Card */}
        <section className="card" style={{ padding: '24px' }}>
          <div className="card-header" style={{ marginBottom: '14px' }}>
            <div>
              <h2 className="card-title" style={{ fontSize: '16px' }}>Local Demo Accounts</h2>
              <p className="card-subtitle">Click any role to auto-fill credentials and test RBAC</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {DEMO_ACCOUNTS.map((demo) => (
              <button
                key={demo.email}
                type="button"
                onClick={() => quickFill(demo)}
                style={{
                  textAlign: 'left',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: demo.tone, fontSize: '13.5px' }}>{demo.label}</strong>
                  <span className="mono" style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                    <Mail size={11} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    {demo.email}
                  </span>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{demo.desc}</span>
                <span className="mono" style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                  Password: {demo.password}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
