import React, { useState } from 'react';
import { CheckCircle2, Database, GitBranch, Play, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { formatMoney } from '../utils/format';

export default function AWSPipeline({ reconciliation, currency, precision, isAdmin, onMutated }) {
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const handleRunImport = async () => {
    setImporting(true);
    setError('');
    try {
      const res = await api.runSyntheticImport();
      setReport(res);
      onMutated();
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  };

  const activeRecon = report || reconciliation;

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="hero-eyebrow">
            <GitBranch size={13} aria-hidden="true" />
            <span>AWS Architecture &amp; Synthetic Data Reconciliation</span>
          </div>
          <h1>AWS Backend &amp; Synthetic Import</h1>
          <p className="hero-subtitle">
            Inspect the Amazon RDS PostgreSQL + Lambda (<code className="mono">cloudwallet-api</code>) architecture and verify the 126-row synthetic billing dataset reconciliation.
          </p>
        </div>

        <div className="hero-controls">
          {isAdmin && (
            <button type="button" className="btn btn-primary" onClick={handleRunImport} disabled={importing}>
              {importing ? <RefreshCw size={15} className="spin" /> : <Play size={15} />}
              {importing ? 'Importing...' : 'Run Idempotent Synthetic Import'}
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="card" style={{ borderColor: 'var(--accent-red)', color: 'var(--accent-red)', padding: '12px 16px' }} role="alert">
          {error}
        </div>
      )}

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Database size={18} color="var(--accent-gold)" />
              <div>
                <h3 className="card-title">Synthetic Billing Reconciliation Report</h3>
                <p className="card-subtitle">Source: <code className="mono">data/billing.csv</code> (stable <code className="mono">source_ref</code> deduplication)</p>
              </div>
            </div>
            {activeRecon?.reconciled ? (
              <span className="badge badge-good">Reconciled</span>
            ) : (
              <span className="badge badge-warning">Pending / Mismatch</span>
            )}
          </div>

          {activeRecon ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>CSV Source Rows</div>
                <div className="mono" style={{ fontSize: '20px', fontWeight: 700 }}>{activeRecon.csvRowCount}</div>
              </div>
              <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>DB Synthetic Rows (Posted)</div>
                <div className="mono" style={{ fontSize: '20px', fontWeight: 700 }}>{activeRecon.dbSyntheticRowCount}</div>
              </div>
              <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>CSV Total</div>
                <div className="mono" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--accent-gold)' }}>
                  {formatMoney(activeRecon.csvTotalExact, precision, currency)}
                </div>
              </div>
              <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>DB Synthetic Total</div>
                <div className="mono" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--accent-green)' }}>
                  {formatMoney(activeRecon.dbSyntheticTotalExact, precision, currency)}
                </div>
              </div>
            </div>
          ) : (
            <p style={{ color: 'var(--text-secondary)' }}>Loading reconciliation metrics...</p>
          )}

          {report && (
            <div style={{ marginTop: '12px', fontSize: '13px', color: 'var(--accent-green)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CheckCircle2 size={15} />
              Import run complete: {report.insertedCount} inserted, {report.skippedCount} skipped (already present).
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">AWS Production Topology</h3>
              <p className="card-subtitle">Defined in <code className="mono">backend/template.yaml</code></p>
            </div>
          </div>

          <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13.5px', color: 'var(--text-secondary)' }}>
            <li><strong>Amazon Cognito + API Gateway HTTP API</strong>: Enforces JWT authentication before invoking Lambda.</li>
            <li><strong>AWS Lambda (<code className="mono">cloudwallet-api</code>)</strong>: Node.js + <code className="mono">pg</code> inside private VPC subnets with conservative pool (<code className="mono">PG_POOL_MAX=3</code>) and concurrency (<code className="mono">10</code>).</li>
            <li><strong>Amazon RDS for PostgreSQL</strong>: Private subnets, TLS (<code className="mono">verify-full</code>) with RDS CA bundle, security group allowing port <code className="mono">5432</code> from Lambda SG only.</li>
            <li><strong>Migration Runner (<code className="mono">cloudwallet-migration-runner</code>)</strong>: Controlled in-VPC Lambda for schema migrations, seeding, and synthetic import.</li>
          </ul>
        </section>
      </div>
    </>
  );
}
