import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import {
  computeConfigBreakdown,
  DEFAULT_CONFIG_A,
  DEFAULT_CONFIG_B,
} from '../utils/analytics';
import { formatMoney, formatPercent } from '../utils/format';
import ConfigurationCard from '../components/ConfigurationCard';

export default function Configuration({
  configA,
  configB,
  onChangeConfigA,
  onChangeConfigB,
  onResetConfigs,
  precision,
}) {
  const [comparedBanner, setComparedBanner] = useState(false);

  const breakA = computeConfigBreakdown(configA);
  const breakB = computeConfigBreakdown(configB);
  const monthlySavings = breakA.total - breakB.total;
  const annualSavings = monthlySavings * 12;
  const savingsPct = breakA.total > 0 ? (monthlySavings / breakA.total) * 100 : 0;

  const chartData = [
    { category: 'Compute', 'Config A': breakA.compute, 'Config B': breakB.compute },
    { category: 'Storage', 'Config A': breakA.storage, 'Config B': breakB.storage },
    { category: 'Queries', 'Config A': breakA.queries, 'Config B': breakB.queries },
    { category: 'Monthly Total', 'Config A': breakA.total, 'Config B': breakB.total },
  ];

  const applyPreset = (name) => {
    if (name === 'demo') {
      onResetConfigs();
    } else if (name === 'workhours') {
      onChangeConfigA(DEFAULT_CONFIG_A);
      onChangeConfigB({ ...DEFAULT_CONFIG_A, hours: 160 });
    } else if (name === 'athena') {
      onChangeConfigA({ ...DEFAULT_CONFIG_A, queries: 4 });
      onChangeConfigB({ ...DEFAULT_CONFIG_B, queries: 1 });
    }
    setComparedBanner(true);
    setTimeout(() => setComparedBanner(false), 2000);
  };

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <SlidersHorizontal size={13} aria-hidden="true" />
            <span>What-If Infrastructure Modeler</span>
          </div>
          <h1>Configuration A/B Simulator</h1>
          <p className="hero-subtitle">
            Compare compute, S3 storage, and Athena query scan scenarios using model.js scenarioCost().
          </p>
        </div>

        <div className="hero-controls">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setComparedBanner(true);
              setTimeout(() => setComparedBanner(false), 2500);
            }}
          >
            <Sparkles size={14} />
            Compare Configurations
          </button>
          <button type="button" className="btn btn-sm" onClick={onResetConfigs}>
            <RotateCcw size={14} />
            Reset Defaults
          </button>
        </div>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
        <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginRight: '4px' }}>
          Quick scenarios:
        </span>
        <button type="button" className="btn btn-sm" onClick={() => applyPreset('demo')}>
          Default Demo (720h vs 240h)
        </button>
        <button type="button" className="btn btn-sm" onClick={() => applyPreset('workhours')}>
          Business Hours (160h)
        </button>
        <button type="button" className="btn btn-sm" onClick={() => applyPreset('athena')}>
          Athena Scan Optimization (4TB vs 1TB)
        </button>
        {comparedBanner && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12.5px', color: 'var(--accent-green)' }}>
            <CheckCircle2 size={14} />
            Comparison updated
          </span>
        )}
      </div>

      <div className="grid-2">
        <ConfigurationCard
          title="Configuration A"
          badgeText={`Annualized: ${formatMoney(breakA.annual, precision)}`}
          accentColor="var(--accent-blue)"
          config={configA}
          onChange={onChangeConfigA}
          precision={precision}
        />
        <ConfigurationCard
          title="Configuration B"
          badgeText={`Annualized: ${formatMoney(breakB.annual, precision)}`}
          accentColor="var(--accent-green)"
          config={configB}
          onChange={onChangeConfigB}
          precision={precision}
        />
      </div>

      <motion.div
        key={Math.round(monthlySavings * 100)}
        initial={{ opacity: 0.75, scale: 0.99 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.22 }}
        className={`savings-banner ${monthlySavings < 0 ? 'is-cost' : ''}`}
        aria-live="polite"
      >
        <div>
          <strong style={{ fontSize: '20px', display: 'block' }}>
            {formatMoney(Math.abs(monthlySavings), precision)} / month{' '}
            {monthlySavings >= 0 ? 'saved with Configuration B' : 'additional cost with Configuration B'}
          </strong>
          <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            {monthlySavings >= 0
              ? `${formatPercent(savingsPct)} reduction vs Configuration A`
              : `${formatPercent(Math.abs(savingsPct))} increase vs Configuration A`}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block' }}>
              Annualized Impact
            </span>
            <strong
              className="mono"
              style={{
                fontSize: '20px',
                color: monthlySavings >= 0 ? 'var(--accent-green)' : 'var(--accent-orange)',
              }}
            >
              {monthlySavings >= 0 ? '+' : '-'}
              {formatMoney(Math.abs(annualSavings), precision)} / yr
            </strong>
          </div>
          <div>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block' }}>
              Config A vs B
            </span>
            <strong className="mono" style={{ fontSize: '20px' }}>
              {formatMoney(breakA.total, precision)} vs {formatMoney(breakB.total, precision)}
            </strong>
          </div>
        </div>
      </motion.div>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Cost Breakdown Comparison</h3>
            <p className="card-subtitle">
              Side-by-side comparison of Compute, Storage, Queries, and Monthly Total
            </p>
          </div>
        </div>

        <div className="chart-box">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 16, left: -4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(242, 201, 138, 0.1)" vertical={false} />
              <XAxis dataKey="category" stroke="#9da8be" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="#9da8be" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v}`} />
              <Tooltip
                formatter={(val) => formatMoney(Number(val), precision)}
                contentStyle={{
                  background: '#0e131e',
                  border: '1px solid rgba(242, 201, 138, 0.35)',
                  borderRadius: '10px',
                  color: '#f7f4ee',
                }}
              />
              <Legend />
              <Bar dataKey="Config A" fill="#ffd15c" radius={[7, 7, 0, 0]} />
              <Bar dataKey="Config B" fill="#24f0a8" radius={[7, 7, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  );
}
