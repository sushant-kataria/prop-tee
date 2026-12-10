import { useEffect, useState, useCallback } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { subscribeTableInvalidation } from '../lib/api';
import { fetchTable, getCachedTable, markTableStale, setCacheUser } from '../lib/tableCache';
import { getDemoTableData } from '../lib/demoData';

const OWNER_TABLES = new Set([
  'rooms',
  'tenants',
  'payments',
  'expenses',
  'complaints',
  'settings',
  'applications',
  'room_history',
  'payment_claims',
]);

// The view-only caretaker login can read only these (the server enforces the same list).
const CARETAKER_TABLES = new Set(['rooms', 'tenants', 'payments', 'room_history']);

const canReadTable = (role: string, tableName: string) =>
  (role === 'owner' && OWNER_TABLES.has(tableName)) ||
  (role === 'caretaker' && CARETAKER_TABLES.has(tableName));

const asRows = <T,>(value: unknown): T[] =>
  Array.isArray(value) ? (value as T[]) : value ? [value as T] : [];

export function useSupabase<T>(tableName: string, _select = '*') {
  const { session, role, isDemo } = useAuth();
  const canUseCache = !isDemo && canReadTable(role, tableName);
  const cached = canUseCache ? getCachedTable(tableName) : undefined;
  const [data, setData] = useState<T[]>(() => asRows<T>(cached));
  const [loading, setLoading] = useState(cached === undefined);

  const fetchData = useCallback(async () => {
    if (isDemo) {
      setData(getDemoTableData(tableName) as T[]);
      setLoading(false);
      return;
    }

    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    if (!session || !canReadTable(role, tableName)) {
      setLoading(false);
      return;
    }

    setCacheUser(session.user?.email || '');
    const ready = getCachedTable(tableName);
    if (ready !== undefined) {
      setData(asRows<T>(ready));
      setLoading(false);
    }

    try {
      setData(asRows<T>(await fetchTable(tableName)));
    } catch (e) {
      console.error(`Error fetching ${tableName}:`, e);
    } finally {
      setLoading(false);
    }
  }, [tableName, session, role, isDemo]);

  useEffect(() => {
    let mounted = true;
    fetchData();

    const unsubscribe = subscribeTableInvalidation(tableName, () => {
      if (mounted) {
        fetchData();
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [tableName, fetchData]);

  const refresh = useCallback(() => {
    markTableStale(tableName);
    return fetchData();
  }, [tableName, fetchData]);

  return { data, loading, setData, refresh };
}
