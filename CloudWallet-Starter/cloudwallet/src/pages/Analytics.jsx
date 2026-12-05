import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Calendar, DollarSign, Flame } from 'lucide-react';
import { anomalies, sumCost } from '../model';
import {
  buildDailySeries,
  buildDepartmentBreakdown,
  buildServiceBreakdown,
} from '../utils/analytics';
import { formatMoney, formatPercent, formatShortDate } from '../utils/format';
import AnomalyCard from '../components/AnomalyCard';
import SpendingChart from '../components/SpendingChart';
import StatCard from '../components/StatCard';

const SERVICE_COLORS = ['#ffd15c', '#d4941e', '#2ce6ff', '#24f0a8'];

export default function Analytics({
  rows,
  departments,
  selectedDepartment,
  onSelectDepartment,
  precision,
  animateNumbers,
}) {
  const allDates = useMemo(() => [...new Set(rows.map((r) => r.date))].sort(), [rows]);
  const allServices = useMemo(() => [...new Set(rows.map((r) => r.service))], [rows]);

  const [serviceFilter, setServiceFilter] = useState('All services');
  const [startDate, setStartDate] = useState(() => allDates[0] || '');
  const [endDate, setEndDate] = useState(() => allDates[allDates.length - 1] || '');

  const effectiveStart = startDate && allDates.includes(startDate) ? startDate : allDates[0] || '';
  const effectiveEnd = endDate && allDates.includes(endDate) ? endDate : allDates[allDates.length - 1] || '';

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (selectedDepartment !== 'All departments' && row.department !== selectedDepartment) {
        return false;
      }
      if (serviceFilter !== 'All services' && row.service !== serviceFilter) {
        return false;
      }
      if (effectiveStart && row.date < effectiveStart) return false;
      if (effectiveEnd && row.date > effectiveEnd) return false;
      return true;
    });
  }, [rows, selectedDepartment, serviceFilter, effectiveStart, effectiveEnd]);

  const filteredTotal = useMemo(() => sumCost(filteredRows), [filteredRows]);
  const filteredAlerts = useMemo(() => anomalies(filteredRows), [filteredRows]);
  const dailySeries = useMemo(
    () => buildDailySeries(filteredRows, filteredAlerts),
    [filteredRows, filteredAlerts]
  );
  const deptBreakdown = useMemo(() => buildDepartmentBreakdown(filteredRows), [filteredRows]);
  const serviceBreakdown = useMemo(() => buildServiceBreakdown(filteredRows), [filteredRows]);

  const avgDaily = dailySeries.length ? filteredTotal / dailySeries.length : 0;
  const highestDay = dailySeries.reduce(
    (best, d) => (d.total > best.total ? d : best),
    dailySeries[0] || { date: 'N/A', total: 0 }
  );

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <Activity size={13} aria-hidden="true" />
            <span>Deep-Dive Cost Explorer</span>
          </div>
          <h1>Spend &amp; Anomaly Analytics</h1>
          <p className="hero-subtitle">
            Filter billing data by department, AWS service category, and date window.
          </p>
        </div>

        <div className="hero-controls">
          <label className="field-label" style={{ minInlineSize: '165px' }}>
            <span>Department</span>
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

          <label className="field-label" style={{ minInlineSize: '150px' }}>
            <span>Service</span>
            <select
              className="select-control"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
            >
              <option value="All services">All services</option>
              {allServices.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          <label className="field-label" style={{ minInlineSize: '135px' }}>
            <span>From</span>
            <select
              className="select-control"
              value={effectiveStart}
              onChange={(e) => {
                const next = e.target.value;
                setStartDate(next);
                if (effectiveEnd && next > effectiveEnd) setEndDate(next);
              }}
            >
              {allDates.map((d) => (
                <option key={d} value={d}>
                  {formatShortDate(d)}
                </option>
              ))}
            </select>
          </label>

          <label className="field-label" style={{ minInlineSize: '135px' }}>
            <span>To</span>
            <select
              className="select-control"
              value={effectiveEnd}
              onChange={(e) => {
                const next = e.target.value;
                setEndDate(next);
                if (effectiveStart && next < effectiveStart) setStartDate(next);
              }}
            >
              {allDates.map((d) => (
                <option key={d} value={d}>
                  {formatShortDate(d)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="kpi-grid">
        <StatCard
          label="Filtered Total Spend"
          numericValue={filteredTotal}
          formatter={(v) => formatMoney(v, precision)}
          icon={DollarSign}
          tone="blue"
          subtitle={`${filteredRows.length} billing records matched`}
          animateNumbers={animateNumbers}
        />
        <StatCard
          label="Average Daily Spend"
          numericValue={avgDaily}
          formatter={(v) => formatMoney(v, precision)}
          icon={Calendar}
          tone="purple"
          subtitle={`Over ${dailySeries.length} selected days`}
          animateNumbers={animateNumbers}
        />
        <StatCard
          label="Highest Spending Day"
          numericValue={highestDay.total}
          formatter={(v) => formatMoney(v, precision)}
          icon={Flame}
          tone="orange"
          badgeText={highestDay.date !== 'N/A' ? formatShortDate(highestDay.date) : 'N/A'}
          badgeTone="warning"
          subtitle="Peak single-day cost"
          animateNumbers={animateNumbers}
        />
        <StatCard
          label="Anomalies in Filter"
          numericValue={filteredAlerts.length}
          formatter={(v) => String(Math.round(v))}
          icon={Activity}
          tone={filteredAlerts.length ? 'orange' : 'green'}
          badgeText={filteredAlerts.length ? 'Spike found' : 'Normal'}
          badgeTone={filteredAlerts.length ? 'warning' : 'good'}
          subtitle="> 2× trailing 7-day average"
          animateNumbers={animateNumbers}
        />
      </section>

      <AnimatePresence mode="wait">
        <motion.div
          key={`${selectedDepartment}-${serviceFilter}-${effectiveStart}-${effectiveEnd}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}
        >
          <section className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Daily Spending Trend</h3>
            <p className="card-subtitle">
              Interactive timeline with anomaly markers highlighted in orange
            </p>
          </div>
        </div>
        {dailySeries.length > 0 ? (
          <SpendingChart daily={dailySeries} precision={precision} showTable={false} />
        ) : (
          <p style={{ color: 'var(--text-secondary)' }}>No records match the current filters.</p>
        )}
      </section>

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Department-wise Spending</h3>
              <p className="card-subtitle">Total USD spend by department in selection</p>
            </div>
          </div>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptBreakdown} margin={{ top: 10, right: 12, left: -6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(242, 201, 138, 0.1)" vertical={false} />
                <XAxis dataKey="name" stroke="#9da8be" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#9da8be" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip
                  formatter={(value) => formatMoney(Number(value), precision)}
                  contentStyle={{
                    background: '#0e131e',
                    border: '1px solid rgba(242, 201, 138, 0.35)',
                    borderRadius: '10px',
                    color: '#f7f4ee',
                  }}
                />
                <Legend />
                <Bar dataKey="cost" name="Spend (USD)" fill="#ffd15c" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Service-wise Distribution</h3>
              <p className="card-subtitle">Compute, Storage, and Athena Queries breakdown</p>
            </div>
          </div>
          <div className="grid-2" style={{ alignItems: 'center' }}>
            <div style={{ inlineSize: '100%', blockSize: '230px', minInlineSize: 0 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={serviceBreakdown}
                    dataKey="cost"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={3}
                  >
                    {serviceBreakdown.map((entry, idx) => (
                      <Cell key={entry.name} fill={SERVICE_COLORS[idx % SERVICE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => formatMoney(Number(value), precision)}
                    contentStyle={{
                      background: '#0b1428',
                      border: '1px solid rgba(32,191,255,0.3)',
                      borderRadius: '10px',
                      color: '#f4f7ff',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {serviceBreakdown.map((svc, idx) => (
                <div
                  key={svc.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        inlineSize: '10px',
                        blockSize: '10px',
                        borderRadius: '50%',
                        background: SERVICE_COLORS[idx % SERVICE_COLORS.length],
                      }}
                    />
                    <span style={{ fontSize: '13.5px', fontWeight: 600 }}>{svc.name}</span>
                  </div>
                  <div style={{ textAlign: 'end' }}>
                    <div className="mono" style={{ fontSize: '13px', fontWeight: 600 }}>
                      {formatMoney(svc.cost, precision)}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                      {formatPercent(svc.share)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

          <AnomalyCard alerts={filteredAlerts} precision={precision} />
        </motion.div>
      </AnimatePresence>
    </>
  );
}
