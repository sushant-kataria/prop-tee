import { useEffect, useState, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useOwnerFilter } from './useOwnerFilter';

export function useSupabase<T>(tableName: string, select = '*') {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const { session } = useAuth();
  const { ownerId } = useOwnerFilter();

  const fetchData = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    try {
      let query = supabase
        .from(tableName)
        .select(select)
        .order('id', { ascending: true });

      // WorkOS user ids are not Postgres UUIDs. This app is one PG, so skip owner_id
      // filtering unless we still have a real UUID from older Supabase-auth rows.
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ownerId || '');
      if (isUuid && ['rooms', 'tenants', 'payments', 'expenses'].includes(tableName)) {
        query = query.eq('owner_id', ownerId);
      }
      if (tableName === 'tenants') {
        query = query.or('application_status.is.null,application_status.neq.pending');
      }

      const { data: result, error } = await query;

      if (error) {
        console.error(`Error fetching ${tableName}:`, error);
      }

      if (result) {
        setData(result as T[]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [tableName, select, ownerId]);

  useEffect(() => {
    let mounted = true;

    if (mounted) {
      fetchData();
    }

    const channel = supabase
      .channel(`${tableName}_changes`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: tableName },
        () => {
          if (mounted) {
            fetchData();
          }
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [tableName, select, session, fetchData]);

  return { data, loading, setData, refresh: fetchData };
}
