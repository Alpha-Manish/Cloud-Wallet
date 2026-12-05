import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Cloud,
  Info,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api/client';
import { formatMoney, formatPercent } from '../utils/format';

export default function BudgetAlerts({
  summary,
  budgets,
  departments,
  budgetMonth,
  onChangeBudgetMonth,
  currency,
  precision,
  isAdmin,
  onMutated,
}) {
  const [companyBudgetAmount, setCompanyBudgetAmount] = useState('');
  const [deptBudgets, setDeptBudgets] = useState({});
  const [savingScope, setSavingScope] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const comp = budgets.find((b) => !b.department_id && b.budget_month === budgetMonth);
    setCompanyBudgetAmount(comp ? String(comp.amount) : '');
    const map = {};
    for (const d of departments) {
      const found = budgets.find((b) => b.department_id === d.id && b.budget_month === budgetMonth);
      map[d.id] = found ? String(found.amount) : '';
    }
    setDeptBudgets(map);
  }, [budgets, departments, budgetMonth]);

  const handleSaveCompanyBudget = async (e) => {
    e.preventDefault();
    const numeric = Number(companyBudgetAmount);
    if (!Number.isFinite(numeric) || numeric < 0) {
      setError('Company budget must be a non-negative number.');
      return;
    }
    setSavingScope('company');
    setError('');
    setFeedback('');
    try {
      await api.upsertBudget({
        budget_month: budgetMonth,
        department_id: null,
        amount: numeric,
      });
      setFeedback(`Saved company budget for ${budgetMonth}: ${formatMoney(numeric, precision, currency)}.`);
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingScope('');
    }
  };

  const handleSaveDeptBudget = async (deptId) => {
    const raw = deptBudgets[deptId];
    const numeric = Number(raw);
    if (raw === '' || !Number.isFinite(numeric) || numeric < 0) {
      setError('Department budget must be a non-negative number.');
      return;
    }
    setSavingScope(deptId);
    setError('');
    setFeedback('');
    try {
      await api.upsertBudget({
        budget_month: budgetMonth,
        department_id: deptId,
        amount: numeric,
      });
      const deptName = departments.find((d) => d.id === deptId)?.name || 'Department';
      setFeedback(`Saved ${deptName} budget for ${budgetMonth}.`);
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingScope('');
    }
  };

  const forecast = summary?.forecast;
  const anomalies = summary?.anomalies || [];
  const anomalyDiagnostics = summary?.anomalyDiagnostics || [];
  const budgetAlerts = summary?.budgetAlerts || [];
  const deptAlloc = summary?.departmentAllocation || [];

  const companyBudget = forecast?.budget;
  const actual = forecast?.actualToDate ?? 0;
  const remaining = companyBudget !== null && companyBudget !== undefined ? companyBudget - actual : null;
  const utilization = companyBudget && companyBudget > 0 ? (actual / companyBudget) * 100 : null;

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <BellRing size={13} aria-hidden="true" />
            <span>Monthly Planning &amp; Completed-Day Forecasting</span>
          </div>
          <h1>Budgets, Forecasts &amp; Alerts</h1>
          <p className="hero-subtitle">
            Manage company and department monthly budgets. Budgets are planning targets and do not move money between accounts.
          </p>
        </div>

        <div className="hero-controls">
          <label className="field-label">
            <span>Budget Month</span>
            <input
              type="month"
              className="input-control mono"
              value={budgetMonth}
              onChange={(e) => onChangeBudgetMonth(e.target.value)}
            />
          </label>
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
        {/* Company Budget & Forecast Card */}
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Company Monthly Budget ({budgetMonth})</h3>
              <p className="card-subtitle">
                Forecast method: <strong>{forecast?.methodLabel || '—'}</strong>
              </p>
            </div>
            <TrendingUp size={18} color="var(--accent-gold)" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
            <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Actual Expenses</div>
              <div className="mono" style={{ fontSize: '20px', fontWeight: 700 }}>{formatMoney(actual, precision, currency)}</div>
            </div>
            <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Remaining Budget</div>
              <div className="mono" style={{ fontSize: '20px', fontWeight: 700, color: remaining !== null && remaining < 0 ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                {remaining !== null ? formatMoney(remaining, precision, currency) : 'No budget set'}
              </div>
            </div>
            <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Utilization</div>
              <div className="mono" style={{ fontSize: '18px', fontWeight: 700 }}>
                {utilization !== null ? formatPercent(utilization, 1) : '—'}
              </div>
            </div>
            <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Projected Month Total</div>
              {forecast?.status === 'insufficient_data' ? (
                <div style={{ fontSize: '13px', color: 'var(--accent-orange)', fontWeight: 600 }}>Insufficient data</div>
              ) : (
                <div className="mono" style={{ fontSize: '18px', fontWeight: 700, color: 'var(--accent-purple)' }}>
                  {formatMoney(forecast?.projectedMonthTotal ?? 0, precision, currency)}
                </div>
              )}
            </div>
          </div>

          {forecast?.status === 'insufficient_data' ? (
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(255, 176, 46, 0.08)', border: '1px solid rgba(255, 176, 46, 0.3)', fontSize: '12.5px', marginBottom: '14px' }}>
              <Info size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
              {forecast.reason}
            </div>
          ) : forecast?.projectedOverspend > 0 ? (
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(255, 92, 124, 0.1)', border: '1px solid rgba(255, 92, 124, 0.35)', fontSize: '12.5px', marginBottom: '14px', color: 'var(--accent-red)' }}>
              Projected overspend: <strong className="mono">{formatMoney(forecast.projectedOverspend, precision, currency)}</strong> above budget.
            </div>
          ) : null}

          {isAdmin && (
            <form onSubmit={handleSaveCompanyBudget} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
              <label className="field-label" style={{ flex: 1 }}>
                <span>Set Company Monthly Budget ({currency})</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input-control mono"
                  value={companyBudgetAmount}
                  onChange={(e) => setCompanyBudgetAmount(e.target.value)}
                  placeholder="300.00"
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={savingScope === 'company'}>
                {savingScope === 'company' ? 'Saving...' : 'Save Budget'}
              </button>
            </form>
          )}
        </section>

        {/* In-App Alerts vs AWS Budgets */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="card-header">
            <div>
              <h3 className="card-title">In-App Budget Alerts vs AWS Budgets</h3>
              <p className="card-subtitle">Clear separation between application ledger alerts and AWS account notifications</p>
            </div>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', fontSize: '12.5px' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
              <BellRing size={14} color="var(--accent-gold)" /> In-App Budget Alerts (Active)
            </strong>
            <span style={{ color: 'var(--text-secondary)' }}>
              Evaluated in real time by <code className="mono">cloudwallet-api</code> against your posted PostgreSQL transactions and configured monthly budgets.
            </span>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', fontSize: '12.5px' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
              <Cloud size={14} color="var(--accent-blue)" /> AWS Budgets Account Notifications (External)
            </strong>
            <span style={{ color: 'var(--text-secondary)' }}>
              Configured separately in AWS Billing &amp; Cost Management via SNS/email for raw AWS account spend. Not triggered by in-app manual budgets.
            </span>
          </div>

          {budgetAlerts.length === 0 ? (
            <div style={{ color: 'var(--accent-green)', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CheckCircle2 size={15} /> All configured budgets are within threshold for {budgetMonth}.
            </div>
          ) : (
            budgetAlerts.map((alert) => (
              <div
                key={alert.scope}
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: `1px solid ${alert.tone === 'danger' ? 'var(--accent-red)' : 'var(--accent-orange)'}`,
                  background: alert.tone === 'danger' ? 'rgba(255,92,124,0.08)' : 'rgba(255,176,46,0.08)',
                  fontSize: '12.5px',
                }}
              >
                <strong>{alert.scope} ({alert.level.toUpperCase()}):</strong> {alert.message}
              </div>
            ))
          )}
        </section>
      </div>

      {/* Department Monthly Budgets Table */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Department Monthly Budgets ({budgetMonth})</h3>
            <p className="card-subtitle">Compare actual posted expenses against department targets</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Department</th>
                <th>Actual Spend</th>
                <th>Monthly Budget ({currency})</th>
                <th>Remaining</th>
                <th>Utilization</th>
                {isAdmin && <th>Save</th>}
              </tr>
            </thead>
            <tbody>
              {deptAlloc.map((d) => (
                <tr key={d.id}>
                  <td><strong>{d.name}</strong></td>
                  <td className="mono">{formatMoney(d.spending, precision, currency)}</td>
                  <td>
                    {isAdmin ? (
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="input-control mono"
                        style={{ maxInlineSize: '140px' }}
                        value={deptBudgets[d.id] ?? ''}
                        onChange={(e) => setDeptBudgets({ ...deptBudgets, [d.id]: e.target.value })}
                        placeholder="Not set"
                      />
                    ) : (
                      <span className="mono">{d.budget !== null ? formatMoney(d.budget, precision, currency) : 'Not set'}</span>
                    )}
                  </td>
                  <td className="mono" style={{ color: d.remainingBudget !== null && d.remainingBudget < 0 ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                    {d.remainingBudget !== null ? formatMoney(d.remainingBudget, precision, currency) : '—'}
                  </td>
                  <td className="mono">{d.utilizationPct !== null ? formatPercent(d.utilizationPct, 1) : '—'}</td>
                  {isAdmin && (
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={savingScope === d.id}
                        onClick={() => handleSaveDeptBudget(d.id)}
                      >
                        {savingScope === d.id ? '...' : 'Save'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Zero-filled 7-day Anomaly Detection */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Daily Spike Anomalies (&gt;2× Prior 7 Complete Days)</h3>
            <p className="card-subtitle">Missing calendar dates are zero-filled; zero baselines and &lt;7-day histories are handled explicitly</p>
          </div>
          <span className="badge badge-info">{anomalies.length} detected</span>
        </div>

        {anomalies.length === 0 ? (
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)' }}>
            No department/service daily expense spikes exceeded 2× their prior 7-day zero-filled average.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {anomalies.map((a) => (
              <div key={`${a.group}-${a.date}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid rgba(255,176,46,0.35)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertTriangle size={16} color="var(--accent-orange)" />
                  <div>
                    <strong>{a.group.replace('/', ' · ')}</strong>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Date: {a.date}</div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="mono" style={{ fontWeight: 700, color: 'var(--accent-orange)' }}>
                    {formatMoney(a.cost, precision, currency)}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    7-day avg: {formatMoney(a.baseline, precision, currency)} ({a.ratio.toFixed(1)}×)
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {anomalyDiagnostics.length > 0 && (
          <div style={{ marginTop: '12px', fontSize: '12px', color: 'var(--text-muted)' }}>
            {anomalyDiagnostics.map((diag) => (
              <div key={diag.group}>{diag.group}: {diag.detail}</div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
