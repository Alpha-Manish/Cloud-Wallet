import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  Calendar,
  ChevronRight,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Sun,
} from 'lucide-react';
import { formatDateTime, formatMoney, formatShortDate } from '../utils/format';

export default function Topbar({
  pageTitle,
  dateRangeLabel,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  onNavigate,
  onSelectDepartment,
  company,
  user,
  alerts,
  budgetAlerts,
  searchItems,
  refreshing,
  lastUpdatedAt,
  onRefresh,
}) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);
  const searchRef = useRef(null);

  const companyName = company?.name || 'CloudWallet';
  const currency = company?.currency || 'USD';
  const timezone = company?.reporting_timezone || 'UTC';

  useEffect(() => {
    const handleOutside = (event) => {
      if (notifRef.current && !notifRef.current.contains(event.target)) setNotifOpen(false);
      if (searchRef.current && !searchRef.current.contains(event.target)) setSearchOpen(false);
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') {
        setNotifOpen(false);
        setSearchOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const filteredSearch = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return searchItems.slice(0, 6);
    return searchItems
      .filter((item) => item.label.toLowerCase().includes(q) || item.meta.toLowerCase().includes(q))
      .slice(0, 8);
  }, [query, searchItems]);

  const notifications = useMemo(() => {
    const list = (alerts || []).map((alert) => ({
      id: `${alert.group}-${alert.date}`,
      title: `${alert.group.replace('/', ' · ')} spike`,
      detail: `${formatShortDate(alert.date)} spent ${formatMoney(alert.cost, 2, currency)} vs ${formatMoney(alert.baseline, 2, currency)} 7-day avg.`,
      tone: 'warning',
      actionPage: 'budget',
    }));
    for (const ba of budgetAlerts || []) {
      list.unshift({
        id: `ba-${ba.scope}`,
        title: `${ba.scope}: ${ba.level}`,
        detail: ba.message,
        tone: ba.tone,
        actionPage: 'budget',
      });
    }
    return list;
  }, [alerts, budgetAlerts, currency]);

  const initials = companyName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'CW';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={19} />
        </button>

        <div className="topbar-heading-group">
          <div className="breadcrumbs" aria-label="Breadcrumb">
            <span>{companyName}</span>
            <ChevronRight size={13} aria-hidden="true" />
            <span>{pageTitle}</span>
          </div>
          <h2 className="topbar-title">{pageTitle}</h2>
        </div>
      </div>

      <div className="topbar-right">
        <div className="search-wrap" ref={searchRef}>
          <div className="search-input-box">
            <Search size={15} color="var(--text-muted)" aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder="Search pages, departments..."
              aria-label="Search CloudWallet"
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchOpen(true);
              }}
            />
          </div>

          <AnimatePresence>
            {searchOpen && (
              <motion.div
                className="search-dropdown"
                role="listbox"
                aria-label="Search results"
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.15 }}
              >
                {filteredSearch.length > 0 ? (
                  filteredSearch.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="search-result-btn"
                      onClick={() => {
                        if (item.departmentId) onSelectDepartment(item.departmentId);
                        onNavigate(item.page);
                        setSearchOpen(false);
                        setQuery('');
                      }}
                    >
                      <span>{item.label}</span>
                      <span className="search-result-meta">{item.meta}</span>
                    </button>
                  ))
                ) : (
                  <div className="search-result-meta" style={{ padding: '10px' }}>
                    No matching results for &ldquo;{query}&rdquo;.
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="date-pill" title="Active reporting window">
          <Calendar size={14} color="var(--accent-gold)" aria-hidden="true" />
          <span>{dateRangeLabel}</span>
        </div>

        <button
          type="button"
          className="btn btn-sm"
          onClick={onRefresh}
          disabled={refreshing}
          title={lastUpdatedAt ? `Last updated: ${formatDateTime(lastUpdatedAt.toISOString(), timezone)}` : 'Refresh data'}
        >
          <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
          <span style={{ fontSize: '12px' }}>
            {refreshing ? 'Syncing…' : lastUpdatedAt ? formatDateTime(lastUpdatedAt.toISOString(), timezone) : 'Refresh'}
          </span>
        </button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          className="icon-btn"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${theme === 'dark' ? 'Warm Daylight' : 'Obsidian Gold'} theme`}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </motion.button>

        <div className="popover-anchor" ref={notifRef}>
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            className="icon-btn"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label="Open notifications"
            aria-expanded={notifOpen}
          >
            <Bell size={17} />
            {notifications.length > 0 && (
              <span className="notif-dot">{notifications.length}</span>
            )}
          </motion.button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                className="notif-popover"
                role="region"
                aria-label="In-app FinOps alerts"
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.97 }}
                transition={{ duration: 0.16 }}
              >
                <div className="notif-header">
                  <strong style={{ fontSize: '14px' }}>In-App Alerts</strong>
                  <span className="badge badge-info">{notifications.length} active</span>
                </div>
                <div className="notif-list">
                  {notifications.length > 0 ? (
                    notifications.map((item) => (
                      <div key={item.id} className="notif-item">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <AlertTriangle
                            size={14}
                            color={item.tone === 'danger' ? 'var(--accent-red)' : 'var(--accent-orange)'}
                          />
                          <strong style={{ fontSize: '13px' }}>{item.title}</strong>
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{item.detail}</p>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ alignSelf: 'flex-start', paddingInline: 0 }}
                          onClick={() => {
                            onNavigate(item.actionPage);
                            setNotifOpen(false);
                          }}
                        >
                          Inspect details
                        </button>
                      </div>
                    ))
                  ) : (
                    <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                      No active anomalies or in-app budget threshold alerts.
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          className="avatar-btn"
          onClick={() => onNavigate('settings')}
          title="Account & workspace settings"
        >
          <span className="avatar-circle" aria-hidden="true">{initials}</span>
          <span className="avatar-label">
            {user?.name || 'User'} ·{' '}
            <strong style={{ textTransform: 'uppercase', color: 'var(--accent-gold)' }}>
              {user?.role === 'owner' ? 'Owner / CEO' : user?.role === 'cfo' ? 'CFO' : 'Client'}
            </strong>
          </span>
        </motion.button>
      </div>
    </header>
  );
}
