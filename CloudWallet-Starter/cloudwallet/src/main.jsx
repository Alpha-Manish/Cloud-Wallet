import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AlertCircle, Cloud, Lock, RefreshCw } from 'lucide-react';
import { useCloudWalletData } from './hooks/useCloudWalletData';
import { formatDateRange } from './utils/format';
import Sidebar, { getNavForRole, NAV_ITEMS } from './components/Sidebar';
import Topbar from './components/Topbar';
import Accounts from './pages/Accounts';
import ActivityLog from './pages/ActivityLog';
import AWSPipeline from './pages/AWSPipeline';
import BudgetAlerts from './pages/BudgetAlerts';
import Categories from './pages/Categories';
import Departments from './pages/Departments';
import Login from './pages/Login';
import Overview from './pages/Overview';
import Settings from './pages/Settings';
import Transactions from './pages/Transactions';
import UsersAndRoles from './pages/UsersAndRoles';
import './style.css';

function readPageFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  return raw || 'overview';
}

function App() {
  const [activePage, setActivePage] = useState(readPageFromHash);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    departmentId: '',
    accountId: '',
    categoryId: '',
    source: 'all',
    budgetMonth: '2026-11',
  });

  const [theme, setTheme] = useState('dark');
  const [density, setDensity] = useState('comfortable');
  const [precision, setPrecision] = useState(2);
  const [animateNumbers, setAnimateNumbers] = useState(true);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onHashChange = () => {
      setActivePage(readPageFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTo = (pageId) => {
    setActivePage(pageId);
    if (window.location.hash !== `#${pageId}`) {
      window.location.hash = `#${pageId}`;
    }
  };

  const {
    user,
    authRequired,
    company,
    departments,
    categories,
    accounts,
    budgets,
    clients,
    users,
    summary,
    reconciliation,
    loading,
    refreshing,
    error,
    lastUpdatedAt,
    invalidationTick,
    refresh,
    invalidateAll,
    logout,
    handleAuthenticated,
  } = useCloudWalletData(filters);

  const role = user?.role || 'client';
  const allowedNav = useMemo(() => getNavForRole(role), [role]);
  const isRouteAllowed = useMemo(
    () => allowedNav.some((item) => item.id === activePage),
    [allowedNav, activePage]
  );

  const onLoginSuccess = (authedUser) => {
    handleAuthenticated(authedUser);
    navigateTo('overview');
  };

  const currency = company?.currency || 'USD';
  const timezone = company?.reporting_timezone || 'UTC';

  const dateRangeLabel = useMemo(() => {
    if (summary?.period) {
      return formatDateRange(summary.period.startDate, summary.period.endDate);
    }
    return 'All dates';
  }, [summary]);

  const searchItems = useMemo(() => {
    const pageItems = allowedNav.map((item) => ({
      id: `page-${item.id}`,
      label: item.label,
      meta: 'Page',
      page: item.id,
    }));
    const deptItems = departments.map((dept) => ({
      id: `dept-${dept.id}`,
      label: `${dept.name} Department`,
      meta: 'Department',
      page: 'departments',
      departmentId: dept.id,
    }));
    return [...pageItems, ...deptItems];
  }, [allowedNav, departments]);

  if (authRequired) {
    return (
      <MotionConfig reducedMotion={animateNumbers ? 'user' : 'always'}>
        <Login onAuthenticated={onLoginSuccess} />
      </MotionConfig>
    );
  }

  if (loading && !summary) {
    return (
      <div className="loading-shell">
        <div className="card" style={{ maxInlineSize: '380px', textAlign: 'center', padding: '28px' }}>
          <div className="brand-logo" style={{ margin: '0 auto 14px' }}>
            <Cloud size={22} />
          </div>
          <h2 style={{ fontSize: '18px', marginBottom: '6px' }}>Loading CloudWallet</h2>
          <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)' }} role="status">
            Verifying role permissions &amp; loading workspace…
          </p>
        </div>
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="loading-shell">
        <div className="card" style={{ maxInlineSize: '480px', padding: '28px' }} role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', color: 'var(--accent-red)' }}>
            <AlertCircle size={22} />
            <h2 style={{ fontSize: '18px' }}>Backend Connection Error</h2>
          </div>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
            {error}. Ensure <code className="mono">cloudwallet-api</code> is running and retry.
          </p>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button type="button" className="btn btn-primary" onClick={refresh}>
              <RefreshCw size={15} />
              Retry Connection
            </button>
            <button type="button" className="btn" onClick={logout}>
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) || allowedNav[0] || NAV_ITEMS[0];
  const alertCount = (summary?.anomalies?.length || 0) + (summary?.budgetAlerts?.length || 0);

  const renderPage = () => {
    if (!isRouteAllowed) {
      return (
        <section className="card" style={{ maxInlineSize: '560px', margin: '36px auto', padding: '28px', textAlign: 'center' }} role="alert">
          <div className="brand-logo" style={{ margin: '0 auto 14px', background: 'rgba(255, 92, 124, 0.16)', color: 'var(--accent-red)' }}>
            <Lock size={22} />
          </div>
          <h2 style={{ fontSize: '20px', marginBottom: '8px' }}>Access Restricted</h2>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '18px' }}>
            Your current role (<strong style={{ textTransform: 'uppercase' }}>{role}</strong>) does not have permission to access <strong>{currentNav?.label || activePage}</strong>.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => navigateTo('overview')}>
            Return to My Dashboard
          </button>
        </section>
      );
    }

    switch (activePage) {
      case 'overview':
        return (
          <Overview
            summary={summary}
            filters={filters}
            onChangeFilters={setFilters}
            departments={departments}
            accounts={accounts}
            categories={categories}
            currency={currency}
            precision={precision}
            animateNumbers={animateNumbers}
            user={user}
            onNavigate={navigateTo}
          />
        );
      case 'transactions':
        return (
          <Transactions
            accounts={accounts}
            departments={departments}
            categories={categories}
            currency={currency}
            timezone={timezone}
            precision={precision}
            isAdmin={role === 'cfo'}
            invalidationTick={invalidationTick}
            onMutated={invalidateAll}
          />
        );
      case 'accounts':
        return (
          <Accounts
            accounts={accounts}
            currency={currency}
            precision={precision}
            isAdmin={role === 'cfo'}
            onMutated={invalidateAll}
          />
        );
      case 'departments':
        return (
          <Departments
            departments={departments}
            currency={currency}
            precision={precision}
            isAdmin={role === 'owner'}
            onMutated={invalidateAll}
          />
        );
      case 'categories':
        return (
          <Categories
            categories={categories}
            currency={currency}
            precision={precision}
            isAdmin={role === 'owner' || role === 'cfo'}
            onMutated={invalidateAll}
          />
        );
      case 'budget':
        return (
          <BudgetAlerts
            summary={summary}
            budgets={budgets}
            departments={departments}
            budgetMonth={filters.budgetMonth}
            onChangeBudgetMonth={(m) => setFilters((f) => ({ ...f, budgetMonth: m }))}
            currency={currency}
            precision={precision}
            isAdmin={role === 'cfo'}
            onMutated={invalidateAll}
          />
        );
      case 'users':
        return (
          <UsersAndRoles
            users={users}
            clients={clients}
            departments={departments}
            currentUser={user}
            onMutated={invalidateAll}
          />
        );
      case 'activity':
        return (
          <ActivityLog
            timezone={timezone}
            invalidationTick={invalidationTick}
          />
        );
      case 'pipeline':
        return (
          <AWSPipeline
            reconciliation={reconciliation}
            currency={currency}
            precision={precision}
            isAdmin={role === 'owner'}
            onMutated={invalidateAll}
          />
        );
      case 'settings':
        return (
          <Settings
            company={company}
            user={user}
            theme={theme}
            onSetTheme={setTheme}
            density={density}
            onSetDensity={setDensity}
            precision={precision}
            onSetPrecision={setPrecision}
            animateNumbers={animateNumbers}
            onSetAnimateNumbers={setAnimateNumbers}
            onMutated={invalidateAll}
            onLogout={logout}
          />
        );
      default:
        return null;
    }
  };

  return (
    <MotionConfig reducedMotion={animateNumbers ? 'user' : 'always'}>
      <div className={`app-shell ${density === 'compact' ? 'density-compact' : ''}`}>
        <Sidebar
          activePage={activePage}
          onNavigate={navigateTo}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          alertCount={alertCount}
          company={company}
          user={user}
          onLogout={logout}
        />

        <div className={`main-wrapper ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
          <Topbar
            pageTitle={currentNav.label}
            dateRangeLabel={dateRangeLabel}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onNavigate={navigateTo}
            onSelectDepartment={(deptId) => setFilters((f) => ({ ...f, departmentId: deptId }))}
            company={company}
            user={user}
            alerts={summary?.anomalies || []}
            budgetAlerts={summary?.budgetAlerts || []}
            searchItems={searchItems}
            refreshing={refreshing}
            lastUpdatedAt={lastUpdatedAt}
            onRefresh={refresh}
          />

          <main className="page-content">
            <AnimatePresence mode="wait">
              <motion.div
                key={activePage}
                initial={{ opacity: 0, y: 12, scale: 0.992 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.995 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}
              >
                {renderPage()}
              </motion.div>
            </AnimatePresence>
          </main>

          <footer className="dashboard-footer">
            <span>
              {company?.name || 'CloudWallet'} · Currency: <strong>{currency}</strong> · Timezone: {timezone}
            </span>
            <span>
              PostgreSQL Ledger + Cloud FinOps · Role: <strong style={{ textTransform: 'uppercase' }}>{role}</strong>
            </span>
          </footer>
        </div>
      </div>
    </MotionConfig>
  );
}

createRoot(document.getElementById('root')).render(<App />);
