import { anomalies, forecast, scenarioCost, sumCost } from '../model.js';

export const DEFAULT_CONFIG_A = {
  instances: 2,
  hours: 720,
  rate: 0.05,
  storage: 100,
  storageRate: 0.023,
  queries: 1,
  queryRate: 5,
};

export const DEFAULT_CONFIG_B = {
  ...DEFAULT_CONFIG_A,
  hours: 240,
};

export function validateSummaryPayload(value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.rows) || value.rows.length === 0) {
    return { valid: false, error: 'summary.json does not contain any billing rows.' };
  }
  const invalidRow = value.rows.find(
    (row) =>
      !row ||
      typeof row.date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
      typeof row.department !== 'string' ||
      !row.department.trim() ||
      typeof row.service !== 'string' ||
      !row.service.trim() ||
      !Number.isFinite(row.cost_usd) ||
      row.cost_usd < 0
  );
  if (invalidRow) {
    return { valid: false, error: 'summary.json contains rows with missing dates, categories, or invalid costs.' };
  }
  return { valid: true, error: '' };
}

export function getDaysInMonth(isoDate) {
  if (!isoDate) return 30;
  const [year, month] = isoDate.split('-').map(Number);
  if (!year || !month) return 30;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function buildDailySeries(rows, detectedAnomalies = []) {
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const anomalyByDate = new Map();
  for (const alert of detectedAnomalies) {
    const existing = anomalyByDate.get(alert.date) || [];
    existing.push(alert);
    anomalyByDate.set(alert.date, existing);
  }

  const totals = forecast(rows);
  const daysInMonth = dates.length ? getDaysInMonth(dates[0]) : 30;
  const dailyProjectedAvg = dates.length ? totals.monthly / daysInMonth : 0;

  return dates.map((date) => {
    const dayRows = rows.filter((r) => r.date === date);
    const total = sumCost(dayRows);
    const dayAlerts = anomalyByDate.get(date) || [];
    return {
      date,
      dayNum: Number(date.slice(-2)),
      total,
      forecastAvg: dailyProjectedAvg,
      hasAnomaly: dayAlerts.length > 0,
      anomalies: dayAlerts,
    };
  });
}

export function buildDepartmentBreakdown(rows) {
  const departments = [...new Set(rows.map((r) => r.department))];
  const total = sumCost(rows);
  return departments
    .map((name) => {
      const deptRows = rows.filter((r) => r.department === name);
      const cost = sumCost(deptRows);
      const services = [...new Set(deptRows.map((r) => r.service))].map((service) => ({
        service,
        cost: sumCost(deptRows.filter((r) => r.service === service)),
      }));
      return {
        name,
        cost,
        share: total > 0 ? (cost / total) * 100 : 0,
        services: services.sort((a, b) => b.cost - a.cost),
        topService: services.sort((a, b) => b.cost - a.cost)[0]?.service || 'Compute',
      };
    })
    .sort((a, b) => b.cost - a.cost);
}

export function buildServiceBreakdown(rows) {
  const services = [...new Set(rows.map((r) => r.service))];
  const total = sumCost(rows);
  return services
    .map((name) => {
      const cost = sumCost(rows.filter((r) => r.service === name));
      return {
        name,
        cost,
        share: total > 0 ? (cost / total) * 100 : 0,
      };
    })
    .sort((a, b) => b.cost - a.cost);
}

export function buildForecastSeries(rows, budget) {
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  if (!dates.length) return [];
  const [year, month] = dates[0].split('-').map(Number);
  const daysInMonth = getDaysInMonth(dates[0]);
  const totals = forecast(rows);
  const avgDaily = totals.days > 0 ? totals.total / totals.days : 0;

  let cumulativeActual = 0;
  const series = [];
  const dailyMap = new Map();
  for (const date of dates) {
    dailyMap.set(Number(date.slice(-2)), sumCost(rows.filter((r) => r.date === date)));
  }

  const lastActualDay = Number(dates[dates.length - 1].slice(-2));
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (dailyMap.has(day)) {
      cumulativeActual += dailyMap.get(day);
      series.push({
        day,
        date: iso,
        actualCumulative: cumulativeActual,
        projectedCumulative: day === lastActualDay ? cumulativeActual : null,
        dailySpend: dailyMap.get(day),
        budgetLine: budget,
      });
    } else {
      const projected = cumulativeActual + avgDaily * (day - lastActualDay);
      series.push({
        day,
        date: iso,
        actualCumulative: null,
        projectedCumulative: projected,
        dailySpend: avgDaily,
        budgetLine: budget,
      });
    }
  }
  return series;
}

export function evaluateBudgetStatus(totals, budget, warningThreshold = 80) {
  const safeBudget = Math.max(0, budget);
  if (safeBudget === 0) {
    return {
      level: totals.total > 0 ? 'exceeded' : 'normal',
      label: totals.total > 0 ? 'Budget exceeded' : 'Within budget',
      tone: totals.total > 0 ? 'danger' : 'good',
      actualUtilization: totals.total > 0 ? 100 : 0,
      projectedUtilization: totals.monthly > 0 ? 100 : 0,
      remaining: 0,
      projectedVariance: -totals.monthly,
    };
  }

  const actualUtilization = (totals.total / safeBudget) * 100;
  const projectedUtilization = (totals.monthly / safeBudget) * 100;
  const remaining = Math.max(0, safeBudget - totals.total);
  const projectedVariance = safeBudget - totals.monthly;

  if (totals.total >= safeBudget) {
    return {
      level: 'exceeded',
      label: 'Exceeded',
      detail: 'Spend to date has reached or exceeded the simulated budget.',
      tone: 'danger',
      actualUtilization,
      projectedUtilization,
      remaining,
      projectedVariance,
    };
  }
  if (totals.monthly >= safeBudget) {
    return {
      level: 'critical',
      label: 'Critical',
      detail: 'Projected monthly spend is on track to exceed budget.',
      tone: 'warning',
      actualUtilization,
      projectedUtilization,
      remaining,
      projectedVariance,
    };
  }
  if (projectedUtilization >= warningThreshold || actualUtilization >= warningThreshold) {
    return {
      level: 'warning',
      label: 'Warning',
      detail: `Utilization is above the ${warningThreshold}% alert threshold.`,
      tone: 'warning',
      actualUtilization,
      projectedUtilization,
      remaining,
      projectedVariance,
    };
  }
  return {
    level: 'normal',
    label: 'Normal',
    detail: 'Current and projected spend are safely within budget.',
    tone: 'good',
    actualUtilization,
    projectedUtilization,
    remaining,
    projectedVariance,
  };
}

export function computeConfigBreakdown(config) {
  const compute = config.instances * config.hours * config.rate;
  const storage = config.storage * config.storageRate;
  const queries = config.queries * config.queryRate;
  const total = scenarioCost(config);
  return {
    compute,
    storage,
    queries,
    total,
    annual: total * 12,
  };
}

export function computeDashboardSummary(rows, budget, warningThreshold = 80) {
  const totals = forecast(rows);
  const alerts = anomalies(rows);
  const daily = buildDailySeries(rows, alerts);
  const departments = buildDepartmentBreakdown(rows);
  const services = buildServiceBreakdown(rows);
  const budgetStatus = evaluateBudgetStatus(totals, budget, warningThreshold);

  const avgDaily = totals.days > 0 ? totals.total / totals.days : 0;
  const highestDay = daily.reduce(
    (best, d) => (d.total > best.total ? d : best),
    daily[0] || { date: '', total: 0 }
  );
  const latestDay = daily[daily.length - 1] || { date: '', total: 0 };
  const prevDays = daily.slice(0, -1);
  const prevAvg = prevDays.length ? prevDays.reduce((s, d) => s + d.total, 0) / prevDays.length : latestDay.total;
  const latestChangePct = prevAvg > 0 ? ((latestDay.total - prevAvg) / prevAvg) * 100 : 0;

  return {
    totals,
    alerts,
    daily,
    departments,
    services,
    budgetStatus,
    avgDaily,
    highestDay,
    latestDay,
    latestChangePct,
  };
}
