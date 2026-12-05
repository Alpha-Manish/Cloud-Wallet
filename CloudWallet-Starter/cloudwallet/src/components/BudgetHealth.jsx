import React from 'react';
import { Sliders } from 'lucide-react';
import { formatMoney, formatPercent } from '../utils/format';

export default function BudgetHealth({
  budget,
  totals,
  budgetStatus,
  precision = 2,
  onOpenBudgetModal,
}) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const cappedPct = Math.min(100, Math.max(0, budgetStatus.actualUtilization));
  const strokeDashoffset = circumference - (cappedPct / 100) * circumference;

  const ringColor =
    budgetStatus.tone === 'danger'
      ? 'var(--accent-red)'
      : budgetStatus.tone === 'warning'
        ? 'var(--accent-gold)'
        : 'var(--accent-green)';

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Budget Health</h3>
          <p className="card-subtitle">Simulated monthly limit &amp; forecast check</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenBudgetModal}>
          <Sliders size={14} />
          Set Budget
        </button>
      </div>

      <div className="budget-ring-layout">
        <div className="ring-wrap" role="img" aria-label={`Budget used ${formatPercent(budgetStatus.actualUtilization)}`}>
          <svg width="138" height="138" viewBox="0 0 138 138">
            <circle
              cx="69"
              cy="69"
              r={radius}
              fill="none"
              stroke="rgba(145, 161, 189, 0.16)"
              strokeWidth="12"
            />
            <circle
              cx="69"
              cy="69"
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              transform="rotate(-90 69 69)"
              style={{
                transition: 'stroke-dashoffset 550ms ease, stroke 250ms ease',
                filter: 'drop-shadow(0 0 8px rgba(255, 209, 92, 0.42))',
              }}
            />
          </svg>
          <div className="ring-center">
            <strong>{formatPercent(budgetStatus.actualUtilization, 0)}</strong>
            <span>Used to date</span>
          </div>
        </div>

        <div className="budget-metrics-list">
          <div className="metric-row">
            <span>Status</span>
            <span className={`badge badge-${budgetStatus.tone}`}>{budgetStatus.label}</span>
          </div>
          <div className="metric-row">
            <span>Budget Target</span>
            <strong>{formatMoney(budget, precision)}</strong>
          </div>
          <div className="metric-row">
            <span>Spend to Date</span>
            <strong>{formatMoney(totals.total, precision)}</strong>
          </div>
          <div className="metric-row">
            <span>Remaining Budget</span>
            <strong style={{ color: 'var(--accent-green)' }}>
              {formatMoney(budgetStatus.remaining, precision)}
            </strong>
          </div>
          <div className="metric-row">
            <span>Projected Monthly</span>
            <strong
              style={{
                color:
                  totals.monthly >= budget ? 'var(--accent-orange)' : 'var(--accent-blue)',
              }}
            >
              {formatMoney(totals.monthly, precision)}
            </strong>
          </div>
        </div>
      </div>

      <p style={{ marginTop: '14px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
        {budgetStatus.detail} Simulator budgets do not modify AWS Budgets in your AWS account.
      </p>
    </section>
  );
}
