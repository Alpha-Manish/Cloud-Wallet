export const sumCost = rows => rows.reduce((sum, row) => sum + row.cost_usd, 0);

export function forecast(rows) {
  const dates = [...new Set(rows.map(row => row.date))].sort();
  if (!dates.length) return { total: 0, monthly: 0, annual: 0, days: 0 };
  const [year, month] = dates[0].split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const total = sumCost(rows);
  const monthly = total / dates.length * daysInMonth;
  return { total, monthly, annual: monthly * 12, days: dates.length };
}

export function anomalies(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.department}/${row.service}`;
    if (!groups.has(key)) groups.set(key, new Map());
    const daily = groups.get(key);
    daily.set(row.date, (daily.get(row.date) || 0) + row.cost_usd);
  }
  const alerts = [];
  for (const [group, daily] of groups) {
    const entries = [...daily].sort(([a], [b]) => a.localeCompare(b));
    for (let index = 7; index < entries.length; index++) {
      const baseline = entries.slice(index - 7, index).reduce((sum, [, cost]) => sum + cost, 0) / 7;
      const [date, cost] = entries[index];
      if (cost > baseline * 2 && cost > 0) alerts.push({ group, date, cost, baseline });
    }
  }
  return alerts.sort((a, b) => b.cost - a.cost);
}

export function scenarioCost(config) {
  return config.instances * config.hours * config.rate + config.storage * config.storageRate + config.queries * config.queryRate;
}
