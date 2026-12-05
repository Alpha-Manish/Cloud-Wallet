import React from 'react';
import { motion } from 'framer-motion';
import {
  BellRing,
  Building2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  GitBranch,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  Receipt,
  Settings,
  Shield,
  Tags,
  X,
} from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, roles: ['owner', 'cfo', 'client'] },
  { id: 'transactions', label: 'Transactions', icon: Receipt, roles: ['owner', 'cfo', 'client'] },
  { id: 'accounts', label: 'Accounts & Subaccounts', icon: Landmark, roles: ['owner', 'cfo'] },
  { id: 'departments', label: 'Departments', icon: Building2, roles: ['owner', 'cfo', 'client'] },
  { id: 'categories', label: 'Categories', icon: Tags, roles: ['owner', 'cfo'] },
  { id: 'budget', label: 'Budgets & Forecast', icon: BellRing, roles: ['owner', 'cfo', 'client'] },
  { id: 'users', label: 'Users & Clients', icon: Shield, roles: ['owner'] },
  { id: 'activity', label: 'Activity Log', icon: History, roles: ['owner', 'cfo'] },
  { id: 'pipeline', label: 'AWS & Import', icon: GitBranch, roles: ['owner', 'cfo'] },
  { id: 'settings', label: 'Settings', icon: Settings, roles: ['owner', 'cfo', 'client'] },
];

export function getNavForRole(role) {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export default function Sidebar({
  activePage,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  alertCount,
  company,
  user,
  onLogout,
}) {
  const companyName = company?.name || 'CloudWallet';
  const currency = company?.currency || 'USD';
  const role = user?.role || 'client';
  const visibleItems = getNavForRole(role);

  const roleLabel =
    role === 'owner' ? 'Owner / CEO' : role === 'cfo' ? 'CFO Console' : 'Client Portal';

  return (
    <>
      {mobileOpen && (
        <div className="mobile-backdrop" onClick={onCloseMobile} aria-hidden="true" />
      )}
      <aside
        className={`sidebar ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="sidebar-brand">
          <div className="brand-mark-wrap">
            <div className="brand-logo" aria-hidden="true" style={{ overflow: 'hidden' }}>
              {company?.logo_url ? (
                <img
                  src={company.logo_url}
                  alt={companyName}
                  style={{ inlineSize: '100%', blockSize: '100%', objectFit: 'cover' }}
                />
              ) : (
                <Cloud size={20} />
              )}
            </div>
            {(!collapsed || mobileOpen) && (
              <div className="brand-text">
                <div className="brand-title" title={companyName}>{companyName}</div>
                <div className="brand-subtitle">{roleLabel} · {currency}</div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>

          {mobileOpen && (
            <button
              type="button"
              className="icon-btn"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav">
          {(!collapsed || mobileOpen) && (
            <div className="nav-section-label">{roleLabel}</div>
          )}
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            const showAlertBadge = item.id === 'budget' && alertCount > 0;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.98 }}
                className={`nav-item ${isActive ? 'is-active' : ''}`}
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                title={collapsed && !mobileOpen ? item.label : undefined}
              >
                {isActive && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    className="nav-active-bg"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    aria-hidden="true"
                  />
                )}
                <Icon size={18} className="nav-item-icon" aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
                {(!collapsed || mobileOpen) && (
                  <>
                    <span className="nav-item-label" style={{ position: 'relative', zIndex: 1 }}>
                      {item.label}
                    </span>
                    {showAlertBadge && (
                      <span className="nav-badge" style={{ position: 'relative', zIndex: 1 }} aria-label={`${alertCount} alerts`}>
                        {alertCount}
                      </span>
                    )}
                  </>
                )}
              </motion.button>
            );
          })}
        </nav>

        <div className="sidebar-footer" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onLogout}
            style={{ justifyContent: collapsed && !mobileOpen ? 'center' : 'flex-start' }}
            title="Sign out"
          >
            <LogOut size={14} />
            {(!collapsed || mobileOpen) && <span>Sign Out</span>}
          </button>
          <div className="aws-sim-badge">
            <span className="aws-sim-dot" aria-hidden="true" />
            {(!collapsed || mobileOpen) && (
              <div className="aws-sim-meta">
                <strong>cloudwallet-api</strong>
                <span>{company?.reporting_timezone || 'UTC'} · RBAC Active</span>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
