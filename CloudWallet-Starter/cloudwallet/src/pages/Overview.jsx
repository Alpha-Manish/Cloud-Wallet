import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart as RePieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  DollarSign,
  Landmark,
  PieChart,
  TrendingUp,
} from 'lucide-react';
import StatCard from '../components/StatCard';
import { formatMoney, formatPercent, formatShortDate } from '../utils/format';

const CHART_COLORS = ['#ffd15c', '#2ce6ff', '#24f0a8', '#a78bfa', '#ffb02e', '#ff5c7c', '#60a5fa'];

export default function Overview({
  summary,
  filters,
  onChangeFilters,
  departments,
  accounts,
  categories,
  currency,
  precision,
  animateNumbers,
  user,
  onNavigate,
}) {
  const [trendMode, setTrendMode] = useState('daily');
  const isClient = user?.role === 'client';
  const isOwner = user?.role === 'owner';

  if (!summary) return null;

  const {
    period,
    totals,
    previousPeriod,
    accountBalances,
    departmentAllocation,
    categoryBreakdown,
    serviceBreakdown,
    dailyTrends,
    monthlyTrends,
    forecast,
    anomalies,
    budgetAlerts,
  } = summary;

  const totalAccountBalance = accountBalances
    .filter((a) => a.isActive)
    .reduce((sum, a) => sum + a.currentBalance, 0);

  const hasPrevExpPct = previousPeriod?.hasSufficientData && previousPeriod.expenseChangePct !== null;
  const expTrendUp = hasPrevExpPct ? previousPeriod.expenseChangePct >= 0 : false;

  const actualBudgetPct =
    forecast?.budget && forecast.budget > 0 ? (forecast.actualToDate / forecast.budget) * 100 : 0;

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <Calendar size={13} aria-hidden="true" />
            <span>
              {period.startDate} → {period.endDate} · {totals.expenseCount} expenses · {totals.incomingCount} inflows
            </span>
          </div>
          <h1>
            {isClient ? 'My Assigned Usage & Expense Dashboard' : 'Company Expense & Cloud Overview'}
          </h1>
          <p className="hero-subtitle">
            {isClient
              ? 'Read-only personal dashboard scoped strictly to your assigned departments, budgets, and usage.'
              : isOwner
                ? 'Company-wide financial summary (read-only). Financial mutations are managed by the CFO.'
                : 'Live financial metrics from PostgreSQL across manual ledger entries and synthetic AWS billing imports.'}
          </p>
        </div>

        <div className="hero-controls" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <label className="field-label">
            <span>From</span>
            <input
              type="date"
              className="input-control"
              value={filters.startDate}
              onChange={(e) => onChangeFilters({ ...filters, startDate: e.target.value })}
            />
          </label>
          <label className="field-label">
            <span>To</span>
            <input
              type="date"
              className="input-control"
              value={filters.endDate}
              onChange={(e) => onChangeFilters({ ...filters, endDate: e.target.value })}
            />
          </label>
          <label className="field-label">
            <span>Department</span>
            <select
              className="select-control"
              value={filters.departmentId}
              onChange={(e) => onChangeFilters({ ...filters, departmentId: e.target.value })}
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </label>
          {!isClient && (
            <label className="field-label">
              <span>Account</span>
              <select
                className="select-control"
                value={filters.accountId}
                onChange={(e) => onChangeFilters({ ...filters, accountId: e.target.value })}
              >
                <option value="">All accounts</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </label>
          )}
          <label className="field-label">
            <span>Category</span>
            <select
              className="select-control"
              value={filters.categoryId}
              onChange={(e) => onChangeFilters({ ...filters, categoryId: e.target.value })}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            <span>Source</span>
            <select
              className="select-control"
              value={filters.source}
              onChange={(e) => onChangeFilters({ ...filters, source: e.target.value })}
            >
              <option value="all">All sources</option>
              <option value="manual">Manual only</option>
              <option value="synthetic_import">Synthetic import only</option>
            </select>
          </label>
        </div>
      </section>

      <section className="kpi-grid" aria-label="Key financial metrics">
        <StatCard
          label="Period Expenses (Posted)"
          numericValue={totals.expenses}
          formatter={(v) => formatMoney(v, precision, currency)}
          icon={DollarSign}
          tone="blue"
          badgeText={
            hasPrevExpPct
              ? `${expTrendUp ? '+' : ''}${formatPercent(previousPeriod.expenseChangePct, 1)}`
              : 'Insufficient prior data'
          }
          badgeTone={hasPrevExpPct ? (expTrendUp ? 'warning' : 'good') : 'info'}
          subtitle={
            hasPrevExpPct ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                {expTrendUp ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                vs {previousPeriod.startDate} – {previousPeriod.endDate}
              </span>
            ) : (
              <span>
                Manual: {formatMoney(totals.manualExpenses, precision, currency)} · Synthetic: {formatMoney(totals.syntheticExpenses, precision, currency)}
              </span>
            )
          }
          animateNumbers={animateNumbers}
          delay={0}
        />

        <StatCard
          label="Incoming Funds (Posted)"
          numericValue={totals.incomingFunds}
          formatter={(v) => formatMoney(v, precision, currency)}
          icon={TrendingUp}
          tone="green"
          badgeText={`${totals.incomingCount} inflows`}
          badgeTone="good"
          subtitle={`Net cash flow: ${formatMoney(totals.netCashFlow, precision, currency)}`}
          animateNumbers={animateNumbers}
          delay={0.05}
        />

        {!isClient && (
          <StatCard
            label="Active Account Balances"
            numericValue={totalAccountBalance}
            formatter={(v) => formatMoney(v, precision, currency)}
            icon={Landmark}
            tone="purple"
            badgeText={`${accountBalances.filter((a) => a.isActive).length} accounts`}
            badgeTone="purple"
            subtitle="Opening + posted incoming − posted expenses"
            animateNumbers={animateNumbers}
            delay={0.1}
          />
        )}

        <StatCard
          label={`Budget (${period.budgetMonth})`}
          numericValue={actualBudgetPct}
          formatter={(v) => (forecast?.budget ? formatPercent(v, 1) : 'No budget')}
          icon={PieChart}
          tone={actualBudgetPct >= 100 ? 'red' : actualBudgetPct >= 80 ? 'orange' : 'green'}
          badgeText={forecast?.status === 'insufficient_data' ? 'Insufficient baseline' : forecast?.methodLabel}
          badgeTone={actualBudgetPct >= 100 ? 'danger' : 'info'}
          progressPercent={forecast?.budget ? Math.min(100, actualBudgetPct) : 0}
          subtitle={
            forecast?.budget
              ? `${formatMoney(forecast.actualToDate, precision, currency)} of ${formatMoney(forecast.budget, precision, currency)}`
              : 'Configure monthly budget in Budgets & Forecast'
          }
          animateNumbers={animateNumbers}
          delay={0.15}
        />
      </section>

      {/* Spending Trends + Category Breakdown */}
      <div className="grid-main-aside">
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Spending &amp; Inflow Trends</h3>
              <p className="card-subtitle">Posted transactions across {trendMode === 'daily' ? 'daily' : 'monthly'} intervals</p>
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className={`btn btn-sm ${trendMode === 'daily' ? 'btn-primary' : ''}`}
                onClick={() => setTrendMode('daily')}
              >
                Daily
              </button>
              <button
                type="button"
                className={`btn btn-sm ${trendMode === 'monthly' ? 'btn-primary' : ''}`}
                onClick={() => setTrendMode('monthly')}
              >
                Monthly
              </button>
            </div>
          </div>

          <div style={{ blockSize: '280px', inlineSize: '100%' }}>
            {(trendMode === 'daily' ? dailyTrends : monthlyTrends).length === 0 ? (
              <div style={{ display: 'grid', placeItems: 'center', blockSize: '100%', color: 'var(--text-secondary)' }}>
                No posted transactions in the selected period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendMode === 'daily' ? dailyTrends : monthlyTrends}>
                  <defs>
                    <linearGradient id="gradExp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ffd15c" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="#ffd15c" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradInc" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#24f0a8" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#24f0a8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis
                    dataKey={trendMode === 'daily' ? 'date' : 'month'}
                    tickFormatter={(v) => (trendMode === 'daily' ? formatShortDate(v) : v)}
                    stroke="var(--text-muted)"
                    fontSize={12}
                  />
                  <YAxis stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip
                    contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '10px' }}
                    formatter={(val) => formatMoney(val, precision, currency)}
                  />
                  <Legend />
                  <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#ffd15c" fill="url(#gradExp)" strokeWidth={2} />
                  <Area type="monotone" dataKey="incoming" name="Incoming Funds" stroke="#24f0a8" fill="url(#gradInc)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Expense Category Breakdown</h3>
              <p className="card-subtitle">Share of posted expenses</p>
            </div>
            {!isClient && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('categories')}>
                Manage <ArrowRight size={13} />
              </button>
            )}
          </div>
          <div style={{ blockSize: '210px', inlineSize: '100%' }}>
            {categoryBreakdown.filter((c) => c.spending > 0).length === 0 ? (
              <div style={{ display: 'grid', placeItems: 'center', blockSize: '100%', color: 'var(--text-secondary)' }}>
                No category expenses yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <RePieChart>
                  <Pie
                    data={categoryBreakdown.filter((c) => c.spending > 0)}
                    dataKey="spending"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {categoryBreakdown.filter((c) => c.spending > 0).map((entry, idx) => (
                      <Cell key={entry.id} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatMoney(val, precision, currency)} />
                </RePieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
            {categoryBreakdown.slice(0, 5).map((cat, idx) => (
              <div key={cat.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ inlineSize: '8px', blockSize: '8px', borderRadius: '50%', background: CHART_COLORS[idx % CHART_COLORS.length] }} />
                  {cat.name}
                </span>
                <span className="mono">{formatMoney(cat.spending, precision, currency)} ({formatPercent(cat.share, 1)})</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Department Allocation + Cloud Services + Alerts */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Department Expense Allocation</h3>
              <p className="card-subtitle">Posted spending vs monthly budget</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('departments')}>
              View all <ArrowRight size={13} />
            </button>
          </div>
          <div style={{ blockSize: '240px', inlineSize: '100%' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={departmentAllocation}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} />
                <YAxis stroke="var(--text-muted)" fontSize={12} />
                <Tooltip
                  contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '10px' }}
                  formatter={(val) => formatMoney(val, precision, currency)}
                />
                <Legend />
                <Bar dataKey="spending" name="Actual Spend" fill="#ffd15c" radius={[6, 6, 0, 0]} />
                <Bar dataKey="budget" name="Monthly Budget" fill="#2ce6ff" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Cloud Service &amp; Alert Summary</h3>
              <p className="card-subtitle">
                {anomalies.length} spike anomalies · {budgetAlerts.length} in-app budget alerts
              </p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('budget')}>
              Inspect <ArrowRight size={13} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {serviceBreakdown.map((svc) => (
              <div key={svc.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
                <div>
                  <strong>{svc.name}</strong>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginLeft: '8px' }}>
                    {svc.transactionCount} tx
                  </span>
                </div>
                <span className="mono">{formatMoney(svc.spending, precision, currency)} ({formatPercent(svc.share, 1)})</span>
              </div>
            ))}

            {anomalies.slice(0, 3).map((a) => (
              <div key={`${a.group}-${a.date}`} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', borderRadius: '10px', border: '1px solid rgba(255, 176, 46, 0.35)', background: 'rgba(255, 176, 46, 0.08)', fontSize: '12.5px' }}>
                <AlertTriangle size={15} color="var(--accent-orange)" />
                <span>
                  <strong>{a.group.replace('/', ' · ')}</strong> on {a.date}:{' '}
                  <span className="mono">{formatMoney(a.cost, precision, currency)}</span> (&gt;2× 7-day avg{' '}
                  <span className="mono">{formatMoney(a.baseline, precision, currency)}</span>)
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
