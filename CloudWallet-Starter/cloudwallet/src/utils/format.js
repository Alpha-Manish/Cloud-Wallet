/**
 * Formatting helpers for CloudWallet FinOps & Expense dashboard.
 */

export function formatMoney(value, decimals = 2, currency = 'USD') {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(safe);
  } catch {
    return `${currency || 'USD'} ${safe.toFixed(decimals)}`;
  }
}

export function formatPercent(value, decimals = 1) {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  return `${safe.toFixed(decimals)}%`;
}

export function formatShortDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatDateTime(isoString, timeZone = 'UTC') {
  if (!isoString) return '—';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return String(isoString);
  try {
    return dt.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    });
  } catch {
    return dt.toISOString();
  }
}

export function formatDateRange(startIso, endIso) {
  if (!startIso && !endIso) return 'All dates';
  if (startIso && !endIso) return `From ${formatShortDate(startIso)}`;
  if (!startIso && endIso) return `Through ${formatShortDate(endIso)}`;
  if (startIso === endIso) return formatShortDate(startIso);
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  if (y1 === y2 && m1 === m2) {
    const monthName = new Date(Date.UTC(y1, m1 - 1, 1)).toLocaleDateString('en-US', {
      month: 'long',
      timeZone: 'UTC',
    });
    return `${monthName} ${d1}–${d2}, ${y1}`;
  }
  return `${formatShortDate(startIso)} – ${formatShortDate(endIso)}, ${y2}`;
}
