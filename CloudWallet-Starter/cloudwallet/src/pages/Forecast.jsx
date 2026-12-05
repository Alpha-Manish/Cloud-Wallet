import React, { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarClock, DollarSign, Info, TrendingUp } from 'lucide-react';
import { buildForecastSeries, getDaysInMonth } from '../utils/analytics';
import { formatMoney, formatShortDate } from '../utils/format';
import StatCard from '../components/StatCard';

export default function Forecast({
  rows,
  departments,
  selectedDepartment,
  onSelectDepartment,
  budget,
  summary,
  precision,
  animateNumbers,
}) {
  const { totals, avgDaily, budgetStatus } = summary;
  const firstDate = rows[0]?.date || '2026-11-01';
  const daysInMonth = getDaysInMonth(firstDate);
  const remainingDays = Math.max(0, daysInMonth - totals.days);

  const forecastSeries = useMemo(
    () => buildForecastSeries(rows, budget),
    [rows, budget]
  );

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <TrendingUp size={13} aria-hidden="true" />
            <span>Linear Run-Rate Modeling</span>
          </div>
          <h1>Cost Forecast</h1>
          <p className="hero-subtitle">
            Projects full-month and annual spend from {totals.days} complete billing days using model.js forecast().
          </p>
        </div>

        <div className="hero-controls">
          <label className="field-label" style={{ minInlineSize: '200px' }}>
            <span>Department scope</span>
            <select
              className="select-control"
              value={selectedDepartment}
              onChange={(e) => onSelectDepartment(e.target.value)}
            >
              <option value="All departments">All departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="kpi-grid">
        <StatCard
          label="Current Spending"
          numericValue={totals.total}
          formatter={(v) => formatMoney(v, precision)}
          icon={DollarSign}
          tone="blue"
          subtitle={`Days 1–${totals.days} actual snapshot`}
          animateNumbers={animateNumbers}
        />
        <StatCard
          label="Predicted Monthly Spend"
          numericValue={totals.monthly}
          formatter={(v) => formatMoney(v, precision)}
          icon={TrendingUp}
          tone="purple"
          badgeText={budgetStatus.label}
          badgeTone={budgetStatus.tone}
          subtitle={`Against ${formatMoney(budget, 0)} budget`}
          animateNumbers={animateNumbers}
        />
        <StatCard
          label="Average Daily Spending"
          numericValue={avgDaily}
          formatter={(v) => formatMoney(v, precision)}
          icon={CalendarClock}
          tone="green"
          subtitle={`Annualized: ${formatMoney(totals.annual, 0)}`}
          animateNumbers={animateNumbers}
        />
        <StatCard
          label="Remaining Period Days"
          numericValue={remainingDays}
          formatter={(v) => `${Math.round(v)} days`}
          icon={CalendarClock}
          tone="orange"
          subtitle={`${daysInMonth}-day month total`}
          animateNumbers={animateNumbers}
        />
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Actual vs Projected Cumulative Monthly Trajectory</h3>
            <p className="card-subtitle">
              Solid blue shows observed snapshot days; dashed purple projects remaining days at {formatMoney(avgDaily, precision)}/day
            </p>
          </div>
          <span className={`badge badge-${budgetStatus.tone}`}>
            Projected: {budgetStatus.label}
          </span>
        </div>

        <div className="chart-box-tall">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={forecastSeries} margin={{ top: 12, right: 18, left: -4, bottom: 6 }}>
              <defs>
                <linearGradient id="cwActualCum" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ffe07d" stopOpacity={0.46} />
                  <stop offset="95%" stopColor="#d4941e" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(242, 201, 138, 0.1)" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={(d) => formatShortDate(d)}
                stroke="#9da8be"
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="#9da8be"
                fontSize={12}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `$${v}`}
              />
              <Tooltip
                labelFormatter={(d) => formatShortDate(d)}
                formatter={(val, name) => [formatMoney(Number(val), precision), name]}
                contentStyle={{
                  background: '#0e131e',
                  border: '1px solid rgba(242, 201, 138, 0.35)',
                  borderRadius: '10px',
                  color: '#f7f4ee',
                }}
              />
              <Legend />
              <Area
                type="monotone"
                dataKey="actualCumulative"
                name="Actual Cumulative Spend"
                stroke="#ffd15c"
                strokeWidth={2.6}
                fill="url(#cwActualCum)"
                connectNulls={false}
              />
              <Line
                type="monotone"
                dataKey="projectedCumulative"
                name="Projected Monthly Trajectory"
                stroke="#2ce6ff"
                strokeWidth={2.2}
                strokeDasharray="6 4"
                dot={false}
                connectNulls={false}
              />
              <ReferenceLine
                y={budget}
                stroke="#ffab4a"
                strokeDasharray="4 4"
                label={{ value: `Simulated Budget (${formatMoney(budget, 0)})`, fill: '#ffab4a', fontSize: 12 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div
          style={{
            marginTop: '14px',
            padding: '12px 14px',
            borderRadius: '10px',
            background: 'rgba(32, 191, 255, 0.08)',
            border: '1px solid rgba(32, 191, 255, 0.2)',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            fontSize: '13px',
            color: 'var(--text-secondary)',
          }}
        >
          <Info size={17} color="var(--accent-blue)" style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>
            This simulator uses synthetic billing from November 1–14, 2026 and computes linear projections via{' '}
            <code className="mono">forecast()</code> in <code className="mono">src/model.js</code>. It does not claim real-time AWS Cost Explorer forecasts.
          </span>
        </div>
      </section>
    </>
  );
}
