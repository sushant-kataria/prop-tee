
import React, { useMemo, useState } from 'react';
import FlipCard, { BackLine, FlipHint } from '../components/FlipCard';
import { useToday } from '../components/RentDates';
import { computeTenantBalanceSummary } from '../lib/balances';
import { RoomStatus, Room, Tenant, Payment, RoomHistoryEntry } from '../types';
import {
  BedDouble,
  Wrench,
  SlidersHorizontal,
  Plus,
  Trash,
  ChevronRight,
} from 'lucide-react';
import { useSupabase } from '../hooks/useSupabase';
import { useAuth } from '../context/AuthContext';
import { apiRequest, invalidateTables } from '../lib/api';
import AddRoomModal from '../components/AddRoomModal';
import PasswordDeleteModal from '../components/PasswordDeleteModal';
import { RoomDetailsModal } from '../components/RoomDetailsModal';
import TenantDetailsModal from '../components/TenantDetailsModal';
import { toast } from '../lib/toast';
import { ListRowsSkeleton } from '@/components/ui/skeleton';

const Rooms: React.FC = () => {
  const { data: roomsRaw, loading: loadingRooms, setData: setRoomsRaw } = useSupabase<any>('rooms');
  const { data: tenants, loading: loadingTenants } = useSupabase<Tenant>('tenants');
  // Already on the phone from Home; only the backs of the cards use them.
  const { data: payments, loading: loadingPayments } = useSupabase<Payment>('payments');
  const { data: roomHistory, loading: loadingHistory } = useSupabase<RoomHistoryEntry>('room_history');
  const today = useToday();
  const { isDemo } = useAuth();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [segment, setSegment] = useState<'All' | 'Vacancies' | 'Occupied'>('All');
  const [floor, setFloor] = useState('All');
  const [filterStatus, setFilterStatus] = useState<RoomStatus | 'All'>('All');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{ show: boolean; room: Room | null }>({
    show: false,
    room: null,
  });
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [selectedTenant, setSelectedTenant] = useState<Tenant | null>(null);

  const loading = loadingRooms || loadingTenants;

  const rooms: Room[] = useMemo(
    () =>
      roomsRaw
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
        .sort((a, b) => {
          const na = parseInt(String(a.number || '0'), 10);
          const nb = parseInt(String(b.number || '0'), 10);
          if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
          return String(a.number || '').localeCompare(String(b.number || ''));
        }),
    [roomsRaw]
  );

  const setRooms = (updater: (prev: Room[]) => Room[]) => {
    setRoomsRaw((prev: any[]) => {
      const mappedPrev: Room[] = prev.map((r: any) => ({
        id: r.id,
        number: r.number,
        type: r.type,
        status: r.status,
        price: r.price,
        floor: r.floor,
        capacity: r.capacity || 1,
        currentOccupancy: r.current_occupancy || 0,
      }));
      const updated = updater(mappedPrev);
      return updated.map((r: Room) => ({
        id: r.id,
        number: r.number,
        type: r.type,
        status: r.status,
        price: r.price,
        floor: r.floor,
        capacity: r.capacity,
        current_occupancy: r.currentOccupancy,
      }));
    });
  };

  const getOccupants = (roomNumber: string): Tenant[] => {
    if (!tenants) return [];
    return tenants.filter(
      (t) => String(t.roomNumber).trim() === String(roomNumber).trim() && t.status !== 'Left'
    );
  };

  const getRoomMetrics = (room: Room) => {
    const cap =
      Number(room.capacity) ||
      (room.type?.toLowerCase().includes('double')
        ? 2
        : room.type?.toLowerCase().includes('triple')
        ? 3
        : 1);
    const occupants = getOccupants(room.number);
    const dbOcc = Number(room.currentOccupancy ?? 0);
    const isSingleFullDouble =
      cap === 2 &&
      occupants.length === 1 &&
      (room.status === RoomStatus.OCCUPIED || Number(occupants[0]?.rentAmount || 0) >= 7500);
    const effectiveOccupied = isSingleFullDouble
      ? cap
      : Math.min(cap, Math.max(occupants.length, dbOcc));
    const vacantBeds =
      room.status === RoomStatus.MAINTENANCE ? 0 : Math.max(0, cap - effectiveOccupied);
    return { cap, occupants, effectiveOccupied, vacantBeds };
  };

  const summary = useMemo(() => {
    let totalVacantBeds = 0;
    let occupied = 0;
    const floors = new Map<string, number>();
    rooms.forEach((r) => {
      const key = String(r.floor ?? 'Unassigned');
      const metrics = getRoomMetrics(r);
      totalVacantBeds += metrics.vacantBeds;
      floors.set(key, (floors.get(key) || 0) + metrics.vacantBeds);
      if (r.status !== RoomStatus.MAINTENANCE) occupied += metrics.effectiveOccupied;
    });
    return {
      totalRooms: rooms.length,
      floors, occupied,
      totalVacantBeds,
    };
  }, [rooms, tenants]);

  const handleDeleteClick = (room: Room) => {
    if (isDemo) {
      toast('Action Restricted: You are in Demo Mode. Cannot delete real data.');
      return;
    }
    if (!room.id) {
      toast('Error: Room ID is missing.');
      return;
    }
    const activeTenants = getOccupants(room.number);
    if (activeTenants.length > 0) {
      toast(
        `Cannot Delete Room ${room.number}\n\nIt is currently occupied by:\n${activeTenants
          .map((t) => `- ${t.name}`)
          .join('\n')}\n\nPlease unassign or delete these tenants first.`
      );
      return;
    }
    setDeleteConfirm({ show: true, room });
  };

  const confirmDelete = async () => {
    const room = deleteConfirm.room;
    setDeleteConfirm({ show: false, room: null });
    if (!room || !room.id) return;

    const previousRooms = [...rooms];
    setRooms((prev) => prev.filter((r) => r.id !== room.id));

    try {
      await apiRequest(`/admin/rooms/${room.id}`, {
        method: 'DELETE',
      });
      invalidateTables('rooms');
    } catch (error: any) {
      console.error('Error deleting room:', error);
      setRooms(() => previousRooms);
      toast(`Failed to delete room: ${error.message}`);
    }
  };

  const handleToggleStatus = async (id: string | number, room: Room) => {
    if (isDemo) {
      toast('Demo Mode: Cannot change room status.');
      return;
    }
    const currentOccupancy = getRoomMetrics(room).effectiveOccupied;
    if (currentOccupancy > 0) {
      toast(`This room has ${currentOccupancy} tenant(s). Please unassign them first.`);
      return;
    }

    const newStatus =
      room.status === RoomStatus.AVAILABLE ? RoomStatus.MAINTENANCE : RoomStatus.AVAILABLE;

    setRooms((prev) => prev.map((r) => (r.id === id ? { ...r, status: newStatus } : r)));

    try {
      await apiRequest(`/admin/rooms/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      invalidateTables('rooms');
    } catch (error) {
      console.error('Error updating status:', error);
      setRooms((prev) => prev.map((r) => (r.id === id ? { ...r, status: room.status } : r)));
    }
  };

  const filteredRooms = useMemo(() => {
    return rooms.filter((room) => {
      if (floor !== 'All' && String(room.floor ?? 'Unassigned') !== floor) return false;
      if (filterStatus !== 'All' && room.status !== filterStatus) return false;
      const { vacantBeds } = getRoomMetrics(room);
      if (segment === 'Vacancies') return vacantBeds > 0;
      if (segment === 'Occupied') return vacantBeds === 0 && room.status !== RoomStatus.MAINTENANCE;
      return true;
    });
  }, [rooms, filterStatus, segment, floor, tenants]);

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Header Row */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[30px] sm:text-4xl font-semibold tracking-tight text-foreground leading-tight">
            Rooms
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Live availability by floor
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddModalOpen(true)}
          aria-label="Add room"
          className="size-10 sm:h-10 sm:w-auto sm:px-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center gap-1.5 shadow-sm hover:opacity-90 active:scale-95 transition-all shrink-0"
        >
          <Plus className="size-5 sm:size-4" />
          <span className="hidden sm:inline text-xs font-semibold">Add Room</span>
        </button>
      </div>

      <div className="figure sage">
        <span className="kicker">Vacant beds</span>
        <strong>{summary.totalVacantBeds}</strong>
        <small>{summary.totalRooms} rooms · {summary.occupied} beds in use</small>
        <div className="flex gap-1 w-full mt-2" aria-hidden="true">
          {Array.from({length: Math.min(80,summary.occupied+summary.totalVacantBeds)}, (_,i) =>
            <span key={i} className={'h-2 flex-1 rounded-full '+(i < Math.round(summary.occupied * Math.min(1,80/(summary.occupied+summary.totalVacantBeds))) ? 'bg-primary' : 'bg-card')}/>)}
        </div>
      </div>
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        Vacancies by floor
        <select className="bg-card border border-border rounded-xl px-3 h-11" value={floor} onChange={e => setFloor(e.target.value)}>
          <option value="All">All floors</option>
          {[...summary.floors].map(([key, free]) => <option value={key} key={key}>Floor {key} · {free} free</option>)}
        </select>
      </label>

      <FlipHint/>
      {/* Segmented Control */}
      <div
        role="tablist"
        aria-label="Room occupancy filter"
        className="grid grid-cols-3 p-1 rounded-full bg-secondary/70 dark:bg-card border border-border/60"
      >
        {(
          [
            { key: 'All', label: 'All rooms' },
            { key: 'Vacancies', label: 'Vacancies' },
            { key: 'Occupied', label: 'Occupied' },
          ] as const
        ).map((item) => {
          const active = segment === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSegment(item.key)}
              className={`h-9 rounded-full text-xs sm:text-sm font-medium transition-all ${
                active
                  ? 'bg-card dark:bg-secondary text-foreground font-semibold shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Directory Header + Filter Popover */}
      <div className="flex items-center justify-between gap-2 pt-1 relative">
        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-foreground">
          Room directory
        </h2>

        <div className="relative">
          <button
            type="button"
            onClick={() => setIsFilterOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full bg-card border px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-colors ${
              filterStatus !== 'All'
                ? 'border-primary text-foreground'
                : 'border-border/80 text-foreground hover:bg-accent/40'
            }`}
          >
            <SlidersHorizontal className="size-3.5 text-muted-foreground" />
            <span>{filterStatus === 'All' ? 'Filter' : filterStatus}</span>
          </button>

          {isFilterOpen && (
            <div className="absolute right-0 top-10 z-20 w-44 bg-card border border-border rounded-2xl shadow-xl overflow-hidden py-1 animate-in fade-in zoom-in-95">
              {(['All', RoomStatus.AVAILABLE, RoomStatus.OCCUPIED, RoomStatus.MAINTENANCE] as const).map(
                (status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => {
                      setFilterStatus(status);
                      setIsFilterOpen(false);
                    }}
                    className={`w-full text-left px-4 py-2 text-xs font-medium transition-colors ${
                      filterStatus === status
                        ? 'bg-[var(--lavender)] text-[var(--lavender-foreground)] font-semibold'
                        : 'text-foreground hover:bg-accent'
                    }`}
                  >
                    {status === 'All' ? 'All statuses' : status}
                  </button>
                )
              )}
            </div>
          )}
        </div>
      </div>

      {/* Grouped Room Directory Card */}
      <div className="grid gap-3 xl:grid-cols-2 deal">
        {loading ? (
          <ListRowsSkeleton rows={7} />
        ) : filteredRooms.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No rooms match the current filter.
          </div>
        ) : (
          filteredRooms.map((room) => {
            const { cap, occupants, effectiveOccupied, vacantBeds } = getRoomMetrics(room);
            const isMaintenance = room.status === RoomStatus.MAINTENANCE;
            const hasVacancy = vacantBeds > 0;

            const back = () => <>
              <h3>Room {room.number}</h3>
              <div>
                {occupants.map(t => {
                  const owes = loadingPayments || loadingHistory ? null
                    : computeTenantBalanceSummary(t, today.slice(0, 7), payments, roomHistory).totalPending;
                  return <BackLine key={t.id} label={t.name} tone={owes ? 'amber' : ''}
                    value={owes === null ? '…' : owes ? `Owes ₹${owes.toLocaleString('en-IN')}` : 'Paid'}/>;
                })}
                {!occupants.length && <BackLine label={isMaintenance ? 'Under maintenance' : 'Nobody staying here'} value=""/>}
                {hasVacancy && <BackLine label={vacantBeds === 1 ? 'Free bed' : 'Free beds'} value={vacantBeds}/>}
              </div>
            </>;

            return (
              <FlipCard key={room.id} name={'Room ' + room.number} className="flip-row" back={back}
                backClassName="sage" onOpen={() => setSelectedRoom(room)}>
              <div
                onClick={() => setSelectedRoom(room)}
                role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' && e.currentTarget === e.target) setSelectedRoom(room); }}
                className="paper flex items-center justify-between gap-3 cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className={`size-10 rounded-2xl flex items-center justify-center shrink-0 ${
                      isMaintenance
                        ? 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
                        : hasVacancy
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                        : 'bg-[var(--lavender-soft)] text-[var(--lavender-foreground)]'
                    }`}
                  >
                    {isMaintenance ? (
                      <Wrench className="size-4" />
                    ) : (
                      <BedDouble className="size-4" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[15px] text-foreground truncate leading-snug">
                      Room {room.number}
                    </p>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {room.type} · Floor {room.floor}
                    </p>
                    <p className="flex gap-1 mt-2" aria-label={effectiveOccupied+' of '+cap+' beds used'}>
                      {Array.from({length: Math.min(cap,24)}, (_,i) => <span key={i} className={'h-1.5 w-6 rounded-full '+(i<effectiveOccupied?'bg-primary':'bg-secondary border border-border')}/>)}
                    </p>
                  </div>
                </div>

                {/* Desktop Quick Utilities on Empty Rooms */}
                <div
                  className="hidden md:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {effectiveOccupied === 0 && (
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(room.id!, room)}
                      title={
                        room.status === RoomStatus.AVAILABLE
                          ? 'Mark Maintenance'
                          : 'Mark Available'
                      }
                      className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors"
                    >
                      <Wrench className="size-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteClick(room)}
                    title="Delete Room"
                    className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                  >
                    <Trash className="size-3.5" />
                  </button>
                </div>

                {/* Right-Aligned Rate + Occupancy */}
                <div className="flex items-center gap-2 shrink-0 text-right">
                  <div>
                    <p className="text-base sm:text-[17px] font-semibold tabular-nums text-foreground leading-tight whitespace-nowrap">
                      ₹{Number(room.price || 0).toLocaleString('en-IN')}
                    </p>
                    <p
                      className={`text-xs font-semibold tabular-nums mt-0.5 whitespace-nowrap ${
                        isMaintenance
                          ? 'text-amber-700 dark:text-amber-400'
                          : hasVacancy
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {isMaintenance
                        ? 'Maintenance'
                        : hasVacancy
                        ? `${vacantBeds} ${vacantBeds === 1 ? 'bed' : 'beds'} open`
                        : `${effectiveOccupied} / ${cap} occupied`}
                    </p>
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground/50 shrink-0" />
                </div>
              </div>
              </FlipCard>
            );
          })
        )}
      </div>

      {/* Password Protected Delete Confirmation Modal */}
      <PasswordDeleteModal
        open={deleteConfirm.show}
        onOpenChange={(open) => setDeleteConfirm((prev) => ({ ...prev, show: open }))}
        title={`Delete Room: ${deleteConfirm.room?.number || ''}`}
        description="Are you sure you want to delete this room? Enter admin security code to confirm."
        itemDetails={
          deleteConfirm.room ? (
            <div className="flex items-center justify-between">
              <span>
                Room #{deleteConfirm.room.number} ({deleteConfirm.room.type})
              </span>
              <span className="font-semibold text-foreground font-mono">
                ₹{Number(deleteConfirm.room.price || 0).toLocaleString('en-IN')}/mo
              </span>
            </div>
          ) : undefined
        }
        onConfirm={confirmDelete}
      />

      <AddRoomModal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} />

      <RoomDetailsModal
        isOpen={!!selectedRoom}
        onClose={() => setSelectedRoom(null)}
        room={selectedRoom}
        tenants={tenants}
        onSelectTenant={(t) => {
          setSelectedRoom(null);
          setSelectedTenant(t);
        }}
        onToggleMaintenance={(r) => r.id && handleToggleStatus(r.id, r)}
        onDeleteRoom={(r) => handleDeleteClick(r)}
      />

      <TenantDetailsModal
        isOpen={!!selectedTenant}
        onClose={() => setSelectedTenant(null)}
        tenant={selectedTenant}
      />
    </div>
  );
};

export default Rooms;
