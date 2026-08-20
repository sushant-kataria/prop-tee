import { useEffect, useState, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useOwnerFilter } from './useOwnerFilter';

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
  const { session } = useAuth();
  const { ownerId } = useOwnerFilter();

  const fetchData = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }

    try {
      let tenantQuery = supabase.from('tenants').select('id, name');
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ownerId || '');
      if (isUuid) tenantQuery = tenantQuery.eq('owner_id', ownerId);

      const { data: tenants, error: tenantsError } = await tenantQuery;

      if (tenantsError) {
        console.error('Error fetching tenants:', tenantsError);
        setLoading(false);
        return;
      }

      const tenantMap = new Map(tenants?.map((t) => [t.id, t.name]) || []);
      const tenantIds = tenants?.map((t) => t.id) || [];

      if (tenantIds.length === 0) {
        setData([]);
        setLoading(false);
        return;
      }

      const { data: result, error } = await supabase
        .from('complaints')
        .select('*')
        .in('tenantId', tenantIds)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching complaints:', error);
      }

      if (result) {
        setData(
          result.map((complaint) => ({
            ...complaint,
            tenantName: tenantMap.get(complaint.tenantId) || 'Unknown Tenant',
          })) as Complaint[]
        );
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    let mounted = true;
    if (mounted) fetchData();

    const complaintsChannel = supabase
      .channel('complaints_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'complaints' }, () => {
        if (mounted) fetchData();
      })
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(complaintsChannel);
    };
  }, [session, fetchData]);

  return { data, loading, setData, refresh: fetchData };
}
