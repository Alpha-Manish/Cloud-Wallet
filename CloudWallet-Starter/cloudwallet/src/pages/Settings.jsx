import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building,
  CheckCircle2,
  LogOut,
  Monitor,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client';
import Modal from '../components/Modal';

const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY'];
const COMMON_TIMEZONES = ['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo'];

export default function Settings({
  company,
  user,
  theme,
  onSetTheme,
  density,
  onSetDensity,
  precision,
  onSetPrecision,
  animateNumbers,
  onSetAnimateNumbers,
  onMutated,
  onLogout,
}) {
  const isOwner = user?.role === 'owner';

  const [form, setForm] = useState({
    name: '',
    logo_url: '',
    reporting_timezone: 'UTC',
    currency: 'USD',
    reporting_start_day: 1,
    warning_threshold: 80,
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const [migOpen, setMigOpen] = useState(false);
  const [targetCurrency, setTargetCurrency] = useState('EUR');
  const [conversionRate, setConversionRate] = useState('0.92');
  const [migConfirm, setMigConfirm] = useState(false);
  const [migrating, setMigrating] = useState(false);

  useEffect(() => {
    if (company) {
      setForm({
        name: company.name || '',
        logo_url: company.logo_url || '',
        reporting_timezone: company.reporting_timezone || 'UTC',
        currency: company.currency || 'USD',
        reporting_start_day: company.reporting_start_day || 1,
        warning_threshold: company.warning_threshold || 80,
      });
    }
  }, [company]);

  const hasTransactions = Number(company?.transaction_count || 0) > 0;

  const handleSaveCompany = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await api.updateCompany({
        ...form,
        reporting_start_day: Number(form.reporting_start_day),
        warning_threshold: Number(form.warning_threshold),
        version: company.version,
      });
      setFeedback('Company settings saved.');
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleMigrateCurrency = async (e) => {
    e.preventDefault();
    setMigrating(true);
    setError('');
    try {
      await api.migrateCurrency({
        target_currency: targetCurrency,
        conversion_rate: Number(conversionRate),
        confirm: migConfirm,
      });
      setMigOpen(false);
      setMigConfirm(false);
      setFeedback(`Migrated company currency to ${targetCurrency}.`);
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setMigrating(false);
    }
  };

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <SettingsIcon size={13} aria-hidden="true" />
            <span>Company Identity, Currency &amp; Preferences</span>
          </div>
          <h1>Company &amp; Workspace Settings</h1>
          <p className="hero-subtitle">
            {isOwner
              ? 'Manage company profile, reporting timezone, currency, and display preferences.'
              : 'View company profile and customize your personal display preferences. Company settings are managed by the Owner.'}
          </p>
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

      <div className="grid-2">
        {/* Company Settings */}
        <section className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Building size={18} color="var(--accent-gold)" />
              <div>
                <h3 className="card-title">Company Settings</h3>
                <p className="card-subtitle">
                  {isOwner ? 'Editable by Owner / CEO' : 'Read-only (Owner permission required)'}
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveCompany} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <label className="field-label">
              <span>Company Name *</span>
              <input
                type="text"
                className="input-control"
                required
                disabled={!isOwner}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <label className="field-label">
              <span>Logo URL (Optional)</span>
              <input
                type="text"
                className="input-control"
                disabled={!isOwner}
                value={form.logo_url}
                onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
                placeholder="https://example.com/logo.png"
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <label className="field-label">
                <span>Reporting Timezone</span>
                <select
                  className="select-control"
                  disabled={!isOwner}
                  value={form.reporting_timezone}
                  onChange={(e) => setForm({ ...form, reporting_timezone: e.target.value })}
                >
                  {COMMON_TIMEZONES.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
                </select>
              </label>

              <label className="field-label">
                <span>Company Currency</span>
                <select
                  className="select-control"
                  disabled={!isOwner || hasTransactions}
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                >
                  {COMMON_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>

            {hasTransactions && isOwner && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', fontSize: '12.5px' }}>
                <span>Currency is locked because {company.transaction_count} transactions exist.</span>
                <button type="button" className="btn btn-sm" onClick={() => setMigOpen(true)}>
                  <RefreshCw size={13} /> Migrate Currency
                </button>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <label className="field-label">
                <span>Month Reporting Start Day (1–28)</span>
                <input
                  type="number"
                  min="1"
                  max="28"
                  className="input-control mono"
                  disabled={!isOwner}
                  value={form.reporting_start_day}
                  onChange={(e) => setForm({ ...form, reporting_start_day: e.target.value })}
                />
              </label>

              <label className="field-label">
                <span>Alert Warning Threshold (%)</span>
                <input
                  type="number"
                  min="1"
                  max="100"
                  className="input-control mono"
                  disabled={!isOwner}
                  value={form.warning_threshold}
                  onChange={(e) => setForm({ ...form, warning_threshold: e.target.value })}
                />
              </label>
            </div>

            {isOwner && (
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ alignSelf: 'flex-start', marginTop: '4px' }}>
                {saving ? 'Saving...' : 'Save Company Settings'}
              </button>
            )}
          </form>
        </section>

        {/* Authenticated Session & Display Preferences */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <section className="card">
            <div className="card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <ShieldCheck size={18} color="var(--accent-green)" />
                <div>
                  <h3 className="card-title">Authenticated Session</h3>
                  <p className="card-subtitle">Signed in as <strong>{user?.email}</strong></p>
                </div>
              </div>
              <span className="badge badge-info" style={{ textTransform: 'uppercase' }}>{user?.role}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                <div><strong>Name:</strong> {user?.name}</div>
                {user?.title && <div><strong>Title:</strong> {user.title}</div>}
                {user?.role === 'client' && (
                  <div><strong>Assigned Departments:</strong> {user.assignedDepartmentIds?.length || 0}</div>
                )}
              </div>
              <button type="button" className="btn btn-sm" onClick={onLogout} style={{ alignSelf: 'flex-start' }}>
                <LogOut size={14} /> Sign Out &amp; Switch Account
              </button>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Monitor size={18} color="var(--accent-purple)" />
                <div>
                  <h3 className="card-title">Display Preferences</h3>
                  <p className="card-subtitle">Theme, density, and number precision</p>
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <label className="field-label">
                <span>Theme</span>
                <select className="select-control" value={theme} onChange={(e) => onSetTheme(e.target.value)}>
                  <option value="dark">Obsidian Gold (Dark)</option>
                  <option value="light">Warm Daylight (Light)</option>
                </select>
              </label>
              <label className="field-label">
                <span>Density</span>
                <select className="select-control" value={density} onChange={(e) => onSetDensity(e.target.value)}>
                  <option value="comfortable">Comfortable</option>
                  <option value="compact">Compact</option>
                </select>
              </label>
              <label className="field-label">
                <span>Decimal Precision</span>
                <select className="select-control" value={precision} onChange={(e) => onSetPrecision(Number(e.target.value))}>
                  <option value={2}>2 decimals</option>
                  <option value={4}>4 decimals</option>
                </select>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', paddingTop: '20px' }}>
                <input
                  type="checkbox"
                  checked={animateNumbers}
                  onChange={(e) => onSetAnimateNumbers(e.target.checked)}
                />
                <span>Animate KPI counters</span>
              </label>
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={migOpen}
        onClose={() => setMigOpen(false)}
        title="Explicit Currency Migration Workflow"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setMigOpen(false)}>Cancel</button>
            <button type="submit" form="mig-form" className="btn btn-primary" disabled={migrating || !migConfirm}>
              {migrating ? 'Migrating...' : 'Convert All Records'}
            </button>
          </>
        }
      >
        <form id="mig-form" onSubmit={handleMigrateCurrency} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            This converts all existing transactions, account opening balances, and budgets from <strong>{company?.currency}</strong> to the target currency in a single atomic database transaction.
          </p>
          <label className="field-label">
            <span>Target Currency *</span>
            <select className="select-control" value={targetCurrency} onChange={(e) => setTargetCurrency(e.target.value)}>
              {COMMON_CURRENCIES.filter((c) => c !== company?.currency).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="field-label">
            <span>Conversion Rate (1 {company?.currency} = ? {targetCurrency}) *</span>
            <input
              type="number"
              step="0.000001"
              min="0.000001"
              className="input-control mono"
              required
              value={conversionRate}
              onChange={(e) => setConversionRate(e.target.value)}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
            <input type="checkbox" checked={migConfirm} onChange={(e) => setMigConfirm(e.target.checked)} />
            <span>I understand all historical amounts will be multiplied by {conversionRate}.</span>
          </label>
        </form>
      </Modal>
    </>
  );
}
