/**
 * Server-side FinOps & Expense Analytics Engine for CloudWallet.
 * Computes period summaries, previous-period comparisons, account balances,
 * completed-day forecasts (excluding today), and zero-filled 7-day anomaly detection.
 */

function toIsoDateInTz(date, timeZone = 'UTC') {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function daysBetweenInclusive(startIso, endIso) {
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.floor((t2 - t1) / 86400000) + 1);
}

function getDaysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

import { HttpError, isClientRole } from './auth.js';

function buildFilterSql(filters, startParamIndex = 2, auth = null) {
  const clauses = [];
  const params = [];
  let idx = startParamIndex;

  if (auth && isClientRole(auth)) {
    if (filters.departmentId && !auth.assignedDepartmentIds.includes(filters.departmentId)) {
      throw new HttpError(403, 'Access denied to unassigned department analytics.', 'FORBIDDEN_SCOPE');
    }
    if (auth.assignedDepartmentIds.length === 0) {
      clauses.push('1 = 0');
    } else {
      clauses.push(`t.department_id = ANY($${idx}::uuid[])`);
      params.push(auth.assignedDepartmentIds);
      idx += 1;
    }
  }

  if (filters.startDate) {
    clauses.push(`t.transaction_date >= $${idx}::date`);
    params.push(filters.startDate);
    idx += 1;
  }
  if (filters.endDate) {
    clauses.push(`t.transaction_date <= $${idx}::date`);
    params.push(filters.endDate);
    idx += 1;
  }
  if (filters.departmentId) {
    clauses.push(`t.department_id = $${idx}::uuid`);
    params.push(filters.departmentId);
    idx += 1;
  }
  if (filters.accountId) {
    clauses.push(`t.account_id = $${idx}::uuid`);
    params.push(filters.accountId);
    idx += 1;
  }
  if (filters.categoryId) {
    clauses.push(`t.category_id = $${idx}::uuid`);
    params.push(filters.categoryId);
    idx += 1;
  }
  if (filters.source && filters.source !== 'all') {
    clauses.push(`t.source = $${idx}`);
    params.push(filters.source);
    idx += 1;
  }

  return {
    sql: clauses.length ? `AND ${clauses.join(' AND ')}` : '',
    params,
  };
}

export async function computeAnalyticsSummary(db, authOrCompanyId, filters = {}) {
  const auth = typeof authOrCompanyId === 'string'
    ? { companyId: authOrCompanyId, role: 'owner', assignedDepartmentIds: [] }
    : authOrCompanyId;
  const companyId = auth.companyId;
  const clientScoped = isClientRole(auth);
  const compRes = await db.query(
    `SELECT id, name, currency, reporting_timezone, reporting_start_day, warning_threshold
     FROM companies WHERE id = $1`,
    [companyId]
  );
  const company = compRes.rows[0];
  const tz = company?.reporting_timezone || 'UTC';
  const todayIso = toIsoDateInTz(new Date(), tz);
  const currentMonth = todayIso.slice(0, 7);

  // Determine effective date window if not explicitly provided
  const boundsRes = await db.query(
    `SELECT MIN(transaction_date)::text AS min_date, MAX(transaction_date)::text AS max_date
     FROM transactions
     WHERE company_id = $1 AND status = 'posted'`,
    [companyId]
  );
  const minDate = boundsRes.rows[0]?.min_date || todayIso;
  const maxDate = boundsRes.rows[0]?.max_date || todayIso;

  const startDate = filters.startDate || minDate;
  const endDate = filters.endDate || maxDate;
  const effectiveFilters = { ...filters, startDate, endDate };

  const filterSql = buildFilterSql(effectiveFilters, 2, auth);

  // 1. Totals for selected period (posted only)
  const totalsRes = await db.query(
    `SELECT
       COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS expenses_total,
       COALESCE(SUM(CASE WHEN t.type = 'incoming_funds' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS incoming_total,
       COUNT(*) FILTER (WHERE t.type = 'expense')::int AS expense_count,
       COUNT(*) FILTER (WHERE t.type = 'incoming_funds')::int AS incoming_count,
       COALESCE(SUM(CASE WHEN t.type = 'expense' AND t.source = 'manual' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS manual_expenses,
       COALESCE(SUM(CASE WHEN t.type = 'expense' AND t.source = 'synthetic_import' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS synthetic_expenses
     FROM transactions t
     WHERE t.company_id = $1 AND t.status = 'posted' ${filterSql.sql}`,
    [companyId, ...filterSql.params]
  );

  const expensesTotal = Number(totalsRes.rows[0].expenses_total);
  const incomingTotal = Number(totalsRes.rows[0].incoming_total);
  const manualExpenses = Number(totalsRes.rows[0].manual_expenses);
  const syntheticExpenses = Number(totalsRes.rows[0].synthetic_expenses);

  // 2. Equivalent previous period comparison
  const periodDays = daysBetweenInclusive(startDate, endDate);
  let previousPeriod = {
    hasSufficientData: false,
    startDate: null,
    endDate: null,
    expensesTotal: 0,
    incomingTotal: 0,
    expenseChangePct: null,
    incomingChangePct: null,
    reason: 'Select a valid date range to compare against the equivalent prior period.',
  };

  if (periodDays > 0) {
    const prevEnd = addDaysIso(startDate, -1);
    const prevStart = addDaysIso(prevEnd, -(periodDays - 1));
    const prevFilterSql = buildFilterSql({ ...filters, startDate: prevStart, endDate: prevEnd }, 2, auth);
    const prevRes = await db.query(
      `SELECT
         COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS expenses_total,
         COALESCE(SUM(CASE WHEN t.type = 'incoming_funds' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS incoming_total,
         COUNT(*)::int AS tx_count
       FROM transactions t
       WHERE t.company_id = $1 AND t.status = 'posted' ${prevFilterSql.sql}`,
      [companyId, ...prevFilterSql.params]
    );
    const prevExp = Number(prevRes.rows[0].expenses_total);
    const prevInc = Number(prevRes.rows[0].incoming_total);
    const prevCount = Number(prevRes.rows[0].tx_count);

    if (prevCount > 0 && prevExp > 0) {
      previousPeriod = {
        hasSufficientData: true,
        startDate: prevStart,
        endDate: prevEnd,
        expensesTotal: prevExp,
        incomingTotal: prevInc,
        expenseChangePct: ((expensesTotal - prevExp) / prevExp) * 100,
        incomingChangePct: prevInc > 0 ? ((incomingTotal - prevInc) / prevInc) * 100 : null,
        reason: null,
      };
    } else {
      previousPeriod = {
        hasSufficientData: false,
        startDate: prevStart,
        endDate: prevEnd,
        expensesTotal: prevExp,
        incomingTotal: prevInc,
        expenseChangePct: null,
        incomingChangePct: null,
        reason: `Insufficient prior-period data (${prevStart} to ${prevEnd}) for percentage comparison.`,
      };
    }
  }

  // 3. Account balances (hidden from client role)
  let accountBalances = [];
  if (!clientScoped) {
    const accountsRes = await db.query(
      `SELECT
         a.id, a.name, a.account_type, a.parent_account_id, a.opening_balance::numeric(14,6), a.source_label, a.is_active,
         COALESCE(SUM(CASE WHEN t.status = 'posted' AND t.type = 'incoming_funds' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS total_incoming,
         COALESCE(SUM(CASE WHEN t.status = 'posted' AND t.type = 'expense' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS total_expenses
       FROM financial_accounts a
       LEFT JOIN transactions t ON t.account_id = a.id AND t.company_id = a.company_id
       WHERE a.company_id = $1
       GROUP BY a.id
       ORDER BY a.is_active DESC, a.name ASC`,
      [companyId]
    );

    accountBalances = accountsRes.rows.map((a) => {
      const opening = Number(a.opening_balance);
      const inc = Number(a.total_incoming);
      const exp = Number(a.total_expenses);
      return {
        id: a.id,
        name: a.name,
        accountType: a.account_type,
        parentAccountId: a.parent_account_id,
        sourceLabel: a.source_label,
        isActive: a.is_active,
        openingBalance: opening,
        totalIncoming: inc,
        totalExpenses: exp,
        currentBalance: opening + inc - exp,
      };
    });
  }

  // 4. Department expense allocation (for selected period)
  const budgetMonth = filters.budgetMonth || endDate.slice(0, 7) || currentMonth;
  const deptScopeClause = clientScoped
    ? (auth.assignedDepartmentIds.length > 0 ? `AND d.id = ANY($${3 + filterSql.params.length}::uuid[])` : 'AND 1 = 0')
    : '';
  const deptParams = clientScoped && auth.assignedDepartmentIds.length > 0
    ? [companyId, ...filterSql.params, budgetMonth, auth.assignedDepartmentIds]
    : [companyId, ...filterSql.params, budgetMonth];

  const deptRes = await db.query(
    `SELECT
       d.id, d.name, d.manager_name, d.is_active,
       COALESCE(SUM(CASE WHEN t.status = 'posted' AND t.type = 'expense' ${filterSql.sql.replace(/\bt\./g, 't.')} THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS spending,
       COUNT(t.id) FILTER (WHERE t.status = 'posted' AND t.type = 'expense' ${filterSql.sql.replace(/\bt\./g, 't.')})::int AS tx_count,
       MAX(b.amount)::numeric(14,2) AS monthly_budget
     FROM departments d
     LEFT JOIN transactions t ON t.department_id = d.id AND t.company_id = d.company_id
     LEFT JOIN budgets b ON b.department_id = d.id AND b.company_id = d.company_id AND b.budget_month = $${2 + filterSql.params.length}
     WHERE d.company_id = $1 ${deptScopeClause}
     GROUP BY d.id
     ORDER BY spending DESC, d.name ASC`,
    deptParams
  );

  const departmentAllocation = deptRes.rows.map((d) => {
    const spending = Number(d.spending);
    const budget = d.monthly_budget !== null ? Number(d.monthly_budget) : null;
    return {
      id: d.id,
      name: d.name,
      managerName: d.manager_name,
      isActive: d.is_active,
      spending,
      share: expensesTotal > 0 ? (spending / expensesTotal) * 100 : 0,
      transactionCount: Number(d.tx_count),
      budget,
      remainingBudget: budget !== null ? budget - spending : null,
      utilizationPct: budget && budget > 0 ? (spending / budget) * 100 : null,
    };
  });

  // 5. Category & Cloud Service breakdown
  const catRes = await db.query(
    `SELECT
       c.id, c.name, c.supports_cloud_service, c.is_active,
       COALESCE(SUM(t.amount), 0)::numeric(14,6) AS spending,
       COUNT(t.id)::int AS tx_count
     FROM expense_categories c
     LEFT JOIN transactions t ON t.category_id = c.id AND t.company_id = c.company_id
       AND t.status = 'posted' AND t.type = 'expense' ${filterSql.sql}
     WHERE c.company_id = $1
     GROUP BY c.id
     ORDER BY spending DESC, c.name ASC`,
    [companyId, ...filterSql.params]
  );

  const categoryBreakdown = catRes.rows.map((c) => {
    const spending = Number(c.spending);
    return {
      id: c.id,
      name: c.name,
      supportsCloudService: c.supports_cloud_service,
      isActive: c.is_active,
      spending,
      share: expensesTotal > 0 ? (spending / expensesTotal) * 100 : 0,
      transactionCount: Number(c.tx_count),
    };
  });

  const svcRes = await db.query(
    `SELECT
       COALESCE(t.cloud_service, 'Non-Cloud / Unassigned') AS service,
       COALESCE(SUM(t.amount), 0)::numeric(14,6) AS spending,
       COUNT(*)::int AS tx_count
     FROM transactions t
     WHERE t.company_id = $1 AND t.status = 'posted' AND t.type = 'expense' ${filterSql.sql}
     GROUP BY COALESCE(t.cloud_service, 'Non-Cloud / Unassigned')
     ORDER BY spending DESC`,
    [companyId, ...filterSql.params]
  );
  const serviceBreakdown = svcRes.rows.map((s) => ({
    name: s.service,
    spending: Number(s.spending),
    share: expensesTotal > 0 ? (Number(s.spending) / expensesTotal) * 100 : 0,
    transactionCount: Number(s.tx_count),
  }));

  // 6. Daily & Monthly trends
  const dailyRes = await db.query(
    `SELECT
       t.transaction_date::text AS date,
       COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS expenses,
       COALESCE(SUM(CASE WHEN t.type = 'incoming_funds' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS incoming
     FROM transactions t
     WHERE t.company_id = $1 AND t.status = 'posted' ${filterSql.sql}
     GROUP BY t.transaction_date
     ORDER BY t.transaction_date ASC`,
    [companyId, ...filterSql.params]
  );
  const dailyTrends = dailyRes.rows.map((r) => ({
    date: r.date,
    expenses: Number(r.expenses),
    incoming: Number(r.incoming),
  }));

  const monthlyRes = await db.query(
    `SELECT
       TO_CHAR(t.transaction_date, 'YYYY-MM') AS month,
       COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS expenses,
       COALESCE(SUM(CASE WHEN t.type = 'incoming_funds' THEN t.amount ELSE 0 END), 0)::numeric(14,6) AS incoming
     FROM transactions t
     WHERE t.company_id = $1 AND t.status = 'posted' ${filterSql.sql}
     GROUP BY TO_CHAR(t.transaction_date, 'YYYY-MM')
     ORDER BY month ASC`,
    [companyId, ...filterSql.params]
  );
  const monthlyTrends = monthlyRes.rows.map((r) => ({
    month: r.month,
    expenses: Number(r.expenses),
    incoming: Number(r.incoming),
  }));

  // 7. Budget & Forecast for budgetMonth
  let companyBudget = null;
  if (clientScoped) {
    if (auth.assignedDepartmentIds.length > 0) {
      const clientBudgetRes = await db.query(
        `SELECT COALESCE(SUM(amount), 0)::numeric(14,2) AS amount
         FROM budgets
         WHERE company_id = $1 AND department_id = ANY($2::uuid[]) AND budget_month = $3`,
        [companyId, auth.assignedDepartmentIds, budgetMonth]
      );
      companyBudget = Number(clientBudgetRes.rows[0]?.amount || 0) || null;
    }
  } else {
    const companyBudgetRes = await db.query(
      `SELECT id, amount::numeric(14,2) AS amount
       FROM budgets
       WHERE company_id = $1 AND department_id IS NULL AND budget_month = $2
       LIMIT 1`,
      [companyId, budgetMonth]
    );
    companyBudget = companyBudgetRes.rows[0] ? Number(companyBudgetRes.rows[0].amount) : null;
  }

  const [bYear, bMonth] = budgetMonth.split('-').map(Number);
  const daysInBudgetMonth = getDaysInMonth(bYear, bMonth);
  const monthStart = `${budgetMonth}-01`;
  const monthEnd = `${budgetMonth}-${String(daysInBudgetMonth).padStart(2, '0')}`;
  const repStartDay = Math.min(company?.reporting_start_day || 1, daysInBudgetMonth);
  const reportingStartIso = `${budgetMonth}-${String(repStartDay).padStart(2, '0')}`;

  // Fetch month expenses by day (scoped by dept/account/cat/source if set, ignoring date range)
  const monthFilter = buildFilterSql({
    departmentId: filters.departmentId,
    accountId: filters.accountId,
    categoryId: filters.categoryId,
    source: filters.source,
    startDate: monthStart,
    endDate: monthEnd,
  }, 2, auth);

  const monthDailyRes = await db.query(
    `SELECT t.transaction_date::text AS date, COALESCE(SUM(t.amount), 0)::numeric(14,6) AS total
     FROM transactions t
     WHERE t.company_id = $1 AND t.status = 'posted' AND t.type = 'expense' ${monthFilter.sql}
     GROUP BY t.transaction_date
     ORDER BY t.transaction_date ASC`,
    [companyId, ...monthFilter.params]
  );
  const monthDailyMap = new Map(monthDailyRes.rows.map((r) => [r.date, Number(r.total)]));
  const monthActualTotal = [...monthDailyMap.values()].reduce((s, v) => s + v, 0);

  let forecastInfo;
  if (budgetMonth === currentMonth) {
    // Current month: forecast using completed calendar days from reportingStartIso through yesterday
    const yesterdayIso = addDaysIso(todayIso, -1);
    if (yesterdayIso < reportingStartIso) {
      forecastInfo = {
        mode: 'current_month',
        methodLabel: 'Completed-Day Run-Rate (excl. today)',
        status: 'insufficient_data',
        reason: `No complete reporting days yet between ${reportingStartIso} and yesterday (${yesterdayIso}). Today's partial spend is excluded from the baseline.`,
        completedDays: 0,
        daysInMonth: daysInBudgetMonth,
        actualToDate: monthActualTotal,
        completedDaysSpend: 0,
        dailyRunRate: null,
        projectedMonthTotal: null,
        projectedOverspend: null,
        budget: companyBudget,
      };
    } else {
      const completedDays = daysBetweenInclusive(reportingStartIso, yesterdayIso);
      let completedDaysSpend = 0;
      for (let i = 0; i < completedDays; i++) {
        const dIso = addDaysIso(reportingStartIso, i);
        completedDaysSpend += monthDailyMap.get(dIso) || 0;
      }
      const dailyRunRate = completedDaysSpend / completedDays;
      const remainingDaysIncludingToday = daysInBudgetMonth - daysBetweenInclusive(monthStart, yesterdayIso);
      const projectedMonthTotal = completedDaysSpend + dailyRunRate * Math.max(0, remainingDaysIncludingToday);
      forecastInfo = {
        mode: 'current_month',
        methodLabel: 'Completed-Day Run-Rate (excl. today)',
        status: 'ok',
        reason: null,
        completedDays,
        daysInMonth: daysInBudgetMonth,
        actualToDate: monthActualTotal,
        completedDaysSpend,
        dailyRunRate,
        projectedMonthTotal,
        projectedOverspend: companyBudget !== null ? Math.max(0, projectedMonthTotal - companyBudget) : null,
        budget: companyBudget,
      };
    }
  } else if (budgetMonth < currentMonth) {
    forecastInfo = {
      mode: 'completed_month',
      methodLabel: 'Completed Month Actuals',
      status: 'ok',
      reason: null,
      completedDays: daysInBudgetMonth,
      daysInMonth: daysInBudgetMonth,
      actualToDate: monthActualTotal,
      completedDaysSpend: monthActualTotal,
      dailyRunRate: monthActualTotal / daysInBudgetMonth,
      projectedMonthTotal: monthActualTotal,
      projectedOverspend: companyBudget !== null ? Math.max(0, monthActualTotal - companyBudget) : null,
      budget: companyBudget,
    };
  } else {
    forecastInfo = {
      mode: 'future_month',
      methodLabel: 'Future Month (No Actuals)',
      status: 'insufficient_data',
      reason: `${budgetMonth} has not started yet.`,
      completedDays: 0,
      daysInMonth: daysInBudgetMonth,
      actualToDate: 0,
      completedDaysSpend: 0,
      dailyRunRate: null,
      projectedMonthTotal: null,
      projectedOverspend: null,
      budget: companyBudget,
    };
  }

  // 8. Anomaly Detection: department/service daily expense > 2x previous 7 complete calendar days' avg (zero-filled)
  const anomalyFilterSql = buildFilterSql(effectiveFilters, 3, auth);
  const anomalyRes = await db.query(
    `SELECT
       d.name AS department,
       COALESCE(t.cloud_service, 'General') AS service,
       t.transaction_date::text AS date,
       SUM(t.amount)::numeric(14,6) AS cost
     FROM transactions t
     JOIN departments d ON d.id = t.department_id
     WHERE t.company_id = $1 AND t.status = 'posted' AND t.type = 'expense'
       AND t.transaction_date < $2::date
       ${anomalyFilterSql.sql}
     GROUP BY d.name, COALESCE(t.cloud_service, 'General'), t.transaction_date
     ORDER BY t.transaction_date ASC`,
    [companyId, todayIso, ...anomalyFilterSql.params]
  );

  // Also include historical dataset dates if dataset is in future/past relative to todayIso
  // Wait: if dataset is in 2026-11 and todayIso is 2026-12-02, `t.transaction_date < todayIso` includes all of 2026-11!
  // Let's group by department/service and zero-fill missing calendar days between min and max date for each group (or global range).
  const groupDailyMap = new Map();
  let globalMinDate = null;
  let globalMaxDate = null;

  for (const row of anomalyRes.rows) {
    const key = `${row.department}/${row.service}`;
    if (!groupDailyMap.has(key)) groupDailyMap.set(key, new Map());
    groupDailyMap.get(key).set(row.date, Number(row.cost));
    if (!globalMinDate || row.date < globalMinDate) globalMinDate = row.date;
    if (!globalMaxDate || row.date > globalMaxDate) globalMaxDate = row.date;
  }

  const anomalies = [];
  const anomalyDiagnostics = [];

  if (globalMinDate && globalMaxDate) {
    const totalCalDays = daysBetweenInclusive(globalMinDate, globalMaxDate);
    for (const [group, dayMap] of groupDailyMap.entries()) {
      if (totalCalDays < 8) {
        anomalyDiagnostics.push({
          group,
          status: 'insufficient_history',
          detail: `Requires at least 8 complete calendar days (7 baseline + 1 target); only ${totalCalDays} available.`,
        });
        continue;
      }

      for (let i = 7; i < totalCalDays; i++) {
        const targetDate = addDaysIso(globalMinDate, i);
        const targetCost = dayMap.get(targetDate) || 0;
        let baselineSum = 0;
        for (let j = i - 7; j < i; j++) {
          const bDate = addDaysIso(globalMinDate, j);
          baselineSum += dayMap.get(bDate) || 0;
        }
        const baselineAvg = baselineSum / 7;
        if (baselineAvg === 0) {
          // Zero baseline handled explicitly: do not trigger infinite-ratio spike alert
          continue;
        }
        if (targetCost > baselineAvg * 2) {
          anomalies.push({
            group,
            date: targetDate,
            cost: targetCost,
            baseline: baselineAvg,
            ratio: targetCost / baselineAvg,
          });
        }
      }
    }
  }
  anomalies.sort((a, b) => b.cost - a.cost);

  // 9. In-app budget alerts (distinct from AWS Budgets account notifications)
  const warningThreshold = company?.warning_threshold || 80;
  const budgetAlerts = [];
  if (companyBudget !== null && companyBudget > 0) {
    const actualUtil = (monthActualTotal / companyBudget) * 100;
    const projUtil = forecastInfo.projectedMonthTotal !== null ? (forecastInfo.projectedMonthTotal / companyBudget) * 100 : null;
    if (monthActualTotal >= companyBudget) {
      budgetAlerts.push({
        scope: 'Company Monthly Budget',
        level: 'exceeded',
        tone: 'danger',
        message: `Actual spend (${monthActualTotal.toFixed(2)}) has reached/exceeded the ${budgetMonth} budget (${companyBudget.toFixed(2)}).`,
      });
    } else if (projUtil !== null && projUtil >= 100) {
      budgetAlerts.push({
        scope: 'Company Monthly Budget',
        level: 'critical',
        tone: 'warning',
        message: `Projected ${budgetMonth} spend (${forecastInfo.projectedMonthTotal.toFixed(2)}) is on track to exceed budget (${companyBudget.toFixed(2)}).`,
      });
    } else if (actualUtil >= warningThreshold || (projUtil !== null && projUtil >= warningThreshold)) {
      budgetAlerts.push({
        scope: 'Company Monthly Budget',
        level: 'warning',
        tone: 'warning',
        message: `Budget utilization is above the ${warningThreshold}% in-app alert threshold.`,
      });
    }
  }

  for (const dept of departmentAllocation) {
    if (dept.budget !== null && dept.budget > 0) {
      const util = (dept.spending / dept.budget) * 100;
      if (dept.spending >= dept.budget) {
        budgetAlerts.push({
          scope: `${dept.name} Department`,
          level: 'exceeded',
          tone: 'danger',
          message: `${dept.name} spending (${dept.spending.toFixed(2)}) exceeded its ${budgetMonth} budget (${dept.budget.toFixed(2)}).`,
        });
      } else if (util >= warningThreshold) {
        budgetAlerts.push({
          scope: `${dept.name} Department`,
          level: 'warning',
          tone: 'warning',
          message: `${dept.name} reached ${util.toFixed(1)}% of its ${budgetMonth} budget.`,
        });
      }
    }
  }

  return {
    company: {
      id: company.id,
      name: company.name,
      currency: company.currency,
      reportingTimezone: tz,
      reportingStartDay: company.reporting_start_day,
      warningThreshold,
    },
    period: {
      startDate,
      endDate,
      days: periodDays,
      budgetMonth,
      todayInCompanyTz: todayIso,
    },
    totals: {
      expenses: expensesTotal,
      incomingFunds: incomingTotal,
      netCashFlow: incomingTotal - expensesTotal,
      manualExpenses,
      syntheticExpenses,
      expenseCount: Number(totalsRes.rows[0].expense_count),
      incomingCount: Number(totalsRes.rows[0].incoming_count),
    },
    previousPeriod,
    accountBalances,
    departmentAllocation,
    categoryBreakdown,
    serviceBreakdown,
    dailyTrends,
    monthlyTrends,
    forecast: forecastInfo,
    anomalies,
    anomalyDiagnostics,
    budgetAlerts,
  };
}
