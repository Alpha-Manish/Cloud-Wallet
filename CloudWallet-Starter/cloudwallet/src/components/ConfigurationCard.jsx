import React from 'react';
import { computeConfigBreakdown } from '../utils/analytics';
import { formatMoney } from '../utils/format';

export const CONFIG_FIELDS = [
  { key: 'instances', label: 'Compute instances', min: 0, max: 100, step: 1 },
  { key: 'rate', label: 'Hourly rate ($/hr)', min: 0, max: 100, step: 0.01 },
  { key: 'hours', label: 'Operating hours / mo', min: 0, max: 744, step: 1 },
  { key: 'storage', label: 'Storage (GB)', min: 0, max: 100000, step: 1 },
  { key: 'storageRate', label: 'Storage rate ($/GB)', min: 0, max: 100, step: 0.001 },
  { key: 'queries', label: 'Athena scan (TB/mo)', min: 0, max: 10000, step: 0.1 },
  { key: 'queryRate', label: 'Query rate ($/TB)', min: 0, max: 100, step: 0.1 },
];

export default function ConfigurationCard({
  title,
  badgeText,
  accentColor = 'var(--accent-blue)',
  config,
  onChange,
  precision = 2,
}) {
  const breakdown = computeConfigBreakdown(config);

  const handleFieldChange = (field, raw) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    const clamped = Math.min(field.max, Math.max(field.min, val));
    onChange({ ...config, [field.key]: clamped });
  };

  return (
    <div className="config-card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div>
          <h4 style={{ fontSize: '16px', color: 'var(--text-main)' }}>{title}</h4>
          {badgeText && (
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{badgeText}</span>
          )}
        </div>
        <div style={{ textAlign: 'end' }}>
          <div className="mono" style={{ fontSize: '20px', fontWeight: 700, color: accentColor }}>
            {formatMoney(breakdown.total, precision)}
          </div>
          <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>per month</span>
        </div>
      </div>

      <div className="config-inputs-grid">
        {CONFIG_FIELDS.map((field) => (
          <label key={field.key} className="field-label">
            <span>{field.label}</span>
            <input
              type="number"
              className="input-control mono"
              min={field.min}
              max={field.max}
              step={field.step}
              value={config[field.key]}
              onChange={(e) => handleFieldChange(field, e.target.value)}
            />
          </label>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: '8px',
          paddingTop: '10px',
          borderTop: '1px solid var(--border-subtle)',
          fontSize: '12px',
        }}
      >
        <div>
          <div style={{ color: 'var(--text-secondary)' }}>Compute</div>
          <strong className="mono">{formatMoney(breakdown.compute, precision)}</strong>
        </div>
        <div>
          <div style={{ color: 'var(--text-secondary)' }}>Storage</div>
          <strong className="mono">{formatMoney(breakdown.storage, precision)}</strong>
        </div>
        <div>
          <div style={{ color: 'var(--text-secondary)' }}>Queries</div>
          <strong className="mono">{formatMoney(breakdown.queries, precision)}</strong>
        </div>
      </div>
    </div>
  );
}
