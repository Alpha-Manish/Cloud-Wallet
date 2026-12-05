import React from 'react';
import { ArrowUpRight, Layers } from 'lucide-react';
import { formatMoney, formatPercent } from '../utils/format';

const DEPT_COLORS = {
  Engineering: '#ffd15c',
  Analytics: '#2ce6ff',
  Marketing: '#e5a525',
};

export default function DepartmentCard({
  department,
  precision = 2,
  selected = false,
  onViewDetails,
}) {
  const color = DEPT_COLORS[department.name] || '#20bfff';

  return (
    <article
      className="card card-interactive"
      style={{
        borderColor: selected ? color : undefined,
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              inlineSize: '36px',
              blockSize: '36px',
              borderRadius: '10px',
              display: 'grid',
              placeItems: 'center',
              background: `${color}22`,
              color,
            }}
          >
            <Layers size={18} />
          </div>
          <div>
            <h3 style={{ fontSize: '15.5px' }}>{department.name}</h3>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              Top driver: {department.topService}
            </span>
          </div>
        </div>
        <span className="badge badge-info">{formatPercent(department.share)}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <strong className="mono" style={{ fontSize: '22px' }}>
          {formatMoney(department.cost, precision)}
        </strong>
        <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>14-day spend</span>
      </div>

      <div className="progress-track">
        <div
          className="progress-fill"
          style={{
            inlineSize: `${Math.min(100, Math.max(4, department.share))}%`,
            background: color,
          }}
        />
      </div>

      {onViewDetails && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ alignSelf: 'flex-start', paddingInline: 0 }}
          onClick={() => onViewDetails(department.name)}
        >
          View Details
          <ArrowUpRight size={14} />
        </button>
      )}
    </article>
  );
}
