import { useEffect, useState, useCallback } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { apiRequest, subscribeTableInvalidation } from '../lib/api';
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

export function useSupabase<T>(tableName: string, _select = '*') {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const { session, role, isDemo } = useAuth();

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

    if (!session || role !== 'owner' || !OWNER_TABLES.has(tableName)) {
      setLoading(false);
      return;
    }

    try {
      const res = await apiRequest<{ data: T[] | T | null }>(
        `/admin/table?name=${encodeURIComponent(tableName)}`
      );
      if (Array.isArray(res?.data)) {
        setData(res.data);
      } else if (res?.data) {
        setData([res.data as T]);
      } else {
        setData([]);
      }
    } catch (e) {
      console.error(`Error fetching ${tableName}:`, e);
    } finally {
      setLoading(false);
    }
  }, [tableName, session, role, isDemo]);

  useEffect(() => {
    let mounted = true;
    if (mounted) {
      fetchData();
    }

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

  return { data, loading, setData, refresh: fetchData };
}
