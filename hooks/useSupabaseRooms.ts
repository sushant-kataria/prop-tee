import { useState, useEffect, useCallback } from 'react';
import { Room } from '../types';
import { useAuth } from '../context/AuthContext';
import { apiRequest, subscribeTableInvalidation } from '../lib/api';

export const useSupabaseRooms = () => {
  const [data, setData] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const { session, role, isDemo } = useAuth();

  const fetchRooms = useCallback(async () => {
    if (!session || role !== 'owner' || isDemo) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ data: any[] }>('/admin/table?name=rooms');
      const roomsData = res?.data || [];
      const mappedRooms: Room[] = roomsData
        .map((r: any) => ({
          id: r.id,
          number: r.number,
          type: r.type,
          status: r.status,
          price: r.price,
          floor: r.floor,
          capacity: r.capacity || 1,
          currentOccupancy: r.current_occupancy || 0,
        }))
        .sort((a: Room, b: Room) => String(a.number).localeCompare(String(b.number)));
      setData(mappedRooms);
    } catch (err) {
      console.error('Error fetching rooms:', err);
    } finally {
      setLoading(false);
    }
  }, [session, role, isDemo]);

  useEffect(() => {
    fetchRooms();
    return subscribeTableInvalidation('rooms', fetchRooms);
  }, [fetchRooms]);

  return { data, loading, setData, refetch: fetchRooms };
};
