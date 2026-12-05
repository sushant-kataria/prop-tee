import { useEffect, useState, useCallback } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { apiRequest, subscribeTableInvalidation } from '../lib/api';

interface Complaint {
  id: number;
  tenantId: number;
  title: string;
  description: string;
  status: string;
  priority: string;
  created_at: string;
  tenantName?: string;
}

export function useComplaints() {
  const [data, setData] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const { session, role, isDemo } = useAuth();

  const fetchData = useCallback(async () => {
    if (!isSupabaseConfigured() || isDemo || !session || role !== 'owner') {
      setLoading(false);
      return;
    }

    try {
      const res = await apiRequest<{ data: Complaint[] }>('/admin/table?name=complaints');
      setData(res?.data || []);
    } catch (e) {
      console.error('Error fetching complaints:', e);
    } finally {
      setLoading(false);
    }
  }, [session, role, isDemo]);

  useEffect(() => {
    let mounted = true;
    if (mounted) fetchData();

    const unsubscribe = subscribeTableInvalidation('complaints', () => {
      if (mounted) fetchData();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [fetchData]);

  return { data, loading, setData, refresh: fetchData };
}
