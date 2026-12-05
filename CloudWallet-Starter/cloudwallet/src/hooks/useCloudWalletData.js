import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getSessionToken, setSessionToken } from '../api/client';

/**
 * Central RBAC-aware data synchronization hook for CloudWallet.
 * Fetches only endpoints permitted for the authenticated user's role.
 */
export function useCloudWalletData(filters) {
  const [user, setUser] = useState(null);
  const [authRequired, setAuthRequired] = useState(!getSessionToken());
  const [company, setCompany] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [clients, setClients] = useState([]);
  const [users, setUsers] = useState([]);
  const [summary, setSummary] = useState(null);
  const [reconciliation, setReconciliation] = useState(null);

  const [loading, setLoading] = useState(Boolean(getSessionToken()));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [invalidationTick, setInvalidationTick] = useState(0);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const logout = useCallback(() => {
    setSessionToken('');
    setUser(null);
    setSummary(null);
    setCompany(null);
    setDepartments([]);
    setCategories([]);
    setAccounts([]);
    setBudgets([]);
    setClients([]);
    setUsers([]);
    setReconciliation(null);
    setAuthRequired(true);
    setError('');
  }, []);

  const fetchAll = useCallback(
    async ({ silent = false } = {}) => {
      const token = getSessionToken();
      if (!token) {
        setAuthRequired(true);
        setLoading(false);
        return;
      }

      if (!silent) setLoading((prev) => (summary ? prev : true));
      setRefreshing(true);
      setError('');
      try {
        const meRes = await api.getMe();
        const me = meRes.user;
        const budgetMonth = filters.budgetMonth || undefined;

        const basePromises = [
          api.getCompany(),
          api.getDepartments(budgetMonth),
          api.getCategories(),
          api.getBudgets(budgetMonth),
          api.getAnalyticsSummary(filters),
          api.getClients(),
        ];

        const isPrivileged = me.role === 'owner' || me.role === 'cfo';
        const [compRes, deptRes, catRes, budgetRes, summaryRes, clientRes] = await Promise.all(basePromises);

        let acctRes = [];
        let reconRes = null;
        let usersRes = [];

        if (isPrivileged) {
          [acctRes, reconRes] = await Promise.all([
            api.getAccounts(),
            api.getSyntheticReconciliation(),
          ]);
        }
        if (me.role === 'owner') {
          usersRes = await api.getUsers();
        }

        if (!mountedRef.current) return;
        setAuthRequired(false);
        setUser(me);
        setCompany(compRes);
        setDepartments(deptRes);
        setCategories(catRes);
        setAccounts(acctRes);
        setBudgets(budgetRes);
        setSummary(summaryRes);
        setClients(clientRes);
        setUsers(usersRes);
        setReconciliation(reconRes);
        setLastUpdatedAt(new Date());
      } catch (err) {
        if (!mountedRef.current) return;
        if (err.status === 401) {
          logout();
          return;
        }
        setError(err.message || 'Failed to load CloudWallet backend data.');
      } finally {
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      filters.startDate,
      filters.endDate,
      filters.departmentId,
      filters.accountId,
      filters.categoryId,
      filters.source,
      filters.budgetMonth,
      invalidationTick,
      logout,
    ]
  );

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    const onFocus = () => {
      if (getSessionToken()) fetchAll({ silent: true });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && getSessionToken()) {
        fetchAll({ silent: true });
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchAll]);

  const invalidateAll = useCallback(() => {
    setInvalidationTick((t) => t + 1);
  }, []);

  const handleAuthenticated = useCallback((authedUser) => {
    setUser(authedUser);
    setAuthRequired(false);
    setInvalidationTick((t) => t + 1);
  }, []);

  return {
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
    refresh: () => fetchAll({ silent: true }),
    invalidateAll,
    logout,
    handleAuthenticated,
  };
}
