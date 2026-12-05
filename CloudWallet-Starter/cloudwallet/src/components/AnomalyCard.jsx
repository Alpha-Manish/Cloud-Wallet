import React from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { formatMoney, formatPercent, formatShortDate } from '../utils/format';

export default function AnomalyCard({ alerts, precision = 2, onInspect }) {
  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">Recent Cost Anomalies</h3>
          <p className="card-subtitle">Days exceeding 2× trailing 7-day average</p>
        </div>
        <span className={`badge ${alerts.length ? 'badge-warning' : 'badge-good'}`}>
          {alerts.length} detected
        </span>
      </div>

      {alerts.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {alerts.map((alert) => {
            const pctIncrease =
              alert.baseline > 0 ? ((alert.cost - alert.baseline) / alert.baseline) * 100 : 0;
            const increase = alert.cost - alert.baseline;
            const severity = pctIncrease >= 300 ? 'High Spike' : 'Elevated';

            return (
              <div
                key={`${alert.group}-${alert.date}`}
                style={{
                  padding: '14px',
                  borderRadius: '12px',
                  background: 'rgba(255, 170, 66, 0.08)',
                  border: '1px solid rgba(255, 170, 66, 0.28)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <AlertTriangle size={16} color="var(--accent-orange)" />
                    <strong style={{ fontSize: '14px' }}>
                      {alert.group.replace('/', ' · ')}
                    </strong>
                  </div>
                  <span className="badge badge-warning">{severity}</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '10px', fontSize: '12.5px' }}>
                  <div>
                    <div style={{ color: 'var(--text-secondary)' }}>Date</div>
                    <strong className="mono">{formatShortDate(alert.date)}</strong>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-secondary)' }}>Spend vs Avg</div>
                    <strong className="mono">
                      {formatMoney(alert.cost, precision)} / {formatMoney(alert.baseline, precision)}
                    </strong>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-secondary)' }}>Increase</div>
                    <strong className="mono" style={{ color: 'var(--accent-orange)' }}>
                      +{formatMoney(increase, precision)} (+{formatPercent(pctIncrease, 0)})
                    </strong>
                  </div>
                </div>

                {onInspect && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ alignSelf: 'flex-start', paddingInline: 0 }}
                    onClick={onInspect}
                  >
                    Inspect anomaly in Analytics
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          style={{
            padding: '18px',
            borderRadius: '12px',
            background: 'rgba(24, 217, 155, 0.07)',
            border: '1px solid rgba(24, 217, 155, 0.22)',
            fontSize: '13.5px',
            color: 'var(--text-secondary)',
          }}
        >
          No spending spikes exceeded 2× the trailing 7-day baseline for this selection.
        </div>
      )}
    </section>
  );
}
