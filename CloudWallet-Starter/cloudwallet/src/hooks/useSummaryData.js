import { useCallback, useEffect, useState } from 'react';
import { validateSummaryPayload } from '../utils/analytics';

export function useSummaryData() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}summary.json`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error(`Could not load summary.json (HTTP ${response.status}).`);
      }
      const json = await response.json();
      const check = validateSummaryPayload(json);
      if (!check.valid) {
        throw new Error(check.error);
      }
      setData(json);
      setLoadedAt(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load summary.json.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { data, loading, error, loadedAt, reload: load };
}
