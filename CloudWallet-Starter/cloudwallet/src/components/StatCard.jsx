import React from 'react';
import { motion } from 'framer-motion';
import { useCountUp } from '../hooks/useCountUp';

export default function StatCard({
  label,
  numericValue,
  formatter,
  icon: Icon,
  tone = 'blue',
  badgeText,
  badgeTone = 'info',
  subtitle,
  progressPercent,
  actionLabel,
  onAction,
  animateNumbers = true,
  delay = 0,
}) {
  const animated = useCountUp(numericValue, 550, animateNumbers);
  const formatted = formatter ? formatter(animated) : String(Math.round(animated));

  return (
    <motion.article
      className="card card-interactive stat-card"
      initial={animateNumbers ? { opacity: 0, y: 12 } : false}
      animate={{ opacity: 1, y: 0 }}
      whileHover={animateNumbers ? { y: -3 } : undefined}
      transition={{ duration: 0.28, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <div className={`stat-icon-box tone-${tone}`} aria-hidden="true">
            <Icon size={18} />
          </div>
        )}
      </div>

      <div className="stat-value">{formatted}</div>

      {typeof progressPercent === 'number' && (
        <div className="progress-track" aria-hidden="true">
          <div
            className="progress-fill"
            style={{
              inlineSize: `${Math.min(100, Math.max(0, progressPercent))}%`,
              background:
                badgeTone === 'danger'
                  ? 'var(--accent-red)'
                  : badgeTone === 'warning'
                    ? 'linear-gradient(90deg, #ffe27a, #d4941e)'
                    : 'linear-gradient(90deg, #ffd15c, var(--accent-green))',
            }}
          />
        </div>
      )}

      <div className="stat-footer">
        <span style={{ minInlineSize: 0 }}>{subtitle}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {badgeText && <span className={`badge badge-${badgeTone}`}>{badgeText}</span>}
          {actionLabel && onAction && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ paddingInline: '6px' }}
              onClick={onAction}
            >
              {actionLabel}
            </button>
          )}
        </div>
      </div>
    </motion.article>
  );
}
