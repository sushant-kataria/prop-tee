import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { BedDouble, Users, IndianRupee, Phone, MessageCircle, CheckCircle2, AlertCircle, History, Loader2, Plus, ArrowRightLeft, CalendarClock, Wrench, Trash } from 'lucide-react';
import { Room, Tenant, Payment, RoomHistoryEntry } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';
import { useSupabase } from '../hooks/useSupabase';
import { computeTenantBalanceSummary } from '../lib/balances';
import RecordPaymentModal from './RecordPaymentModal';
import MoveRoomModal from './MoveRoomModal';

const formatBillingMonth = (ym?: string | null) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' });
};

interface RoomDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  room: Room | null;
  tenants: Tenant[];
  onSelectTenant?: (tenant: Tenant) => void;
  onToggleMaintenance?: (room: Room) => void;
  onDeleteRoom?: (room: Room) => void;
}

export const RoomDetailsModal: React.FC<RoomDetailsModalProps> = ({
  isOpen,
  onClose,
  room,
  tenants,
  onSelectTenant,
  onToggleMaintenance,
  onDeleteRoom,
}) => {
  const { data: allPayments } = useSupabase<Payment>('payments');
  const { data: allRoomHistory } = useSupabase<RoomHistoryEntry>('room_history');
  const [historyEntries, setHistoryEntries] = useState<RoomHistoryEntry[]>([]);
  const [roomPayments, setRoomPayments] = useState<Payment[]>([]);
  const [roomPastTenants, setRoomPastTenants] = useState<Tenant[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<Tenant | null>(null);
  const [isRoomPaymentOpen, setIsRoomPaymentOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState<Tenant | null>(null);
  const [noteTarget, setNoteTarget] = useState<Tenant | null>(null);
  const [noteDate, setNoteDate] = useState('');
  const [noteLabel, setNoteLabel] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const currentCalMonth = (() => {
    const paidMonths = allPayments
      .map((p) => p.billing_month || (p.date ? p.date.substring(0, 7) : ''))
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));
    return paidMonths[0] || new Date().toISOString().slice(0, 7);
  })();

  const roomNum = room ? String(room.number || (room as any).room_number || '') : '';

  useEffect(() => {
    if (!isOpen || !roomNum) return;
    let active = true;
    setLoadingHistory(true);
    apiRequest<{ history: RoomHistoryEntry[]; tenants: Tenant[]; payments: Payment[] }>(
      `/admin/rooms/${encodeURIComponent(roomNum)}/history`
    )
      .then((res) => {
        if (!active) return;
        setHistoryEntries(res?.history || []);
        setRoomPastTenants((res?.tenants || []).filter((t) => t.status === 'Left'));
        setRoomPayments(res?.payments || []);
      })
      .catch(() => {
        if (!active) return;
        setHistoryEntries([]);
        setRoomPastTenants(
          tenants.filter((t) => String(t.roomNumber) === roomNum && t.status === 'Left')
        );
        setRoomPayments([]);
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    const openInlineNoteEditor = (tenant: Tenant) => {
    setNoteTarget(tenant);
    setNoteDate(tenant.followup_date || '');
    setNoteLabel(tenant.followup_label || '');
    setNoteBody(tenant.notes || '');
  };

  const handleSaveRoomNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTarget?.id) return;
    setSavingNote(true);
    try {
      const derivedLabel =
        noteLabel.trim() ||
        (noteDate
          ? new Date(`${noteDate}T00:00:00`).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            })
          : '');
      await apiRequest(`/admin/tenants/${noteTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          followup_date: noteDate || null,
          followup_label: derivedLabel || null,
          notes: noteBody.trim() || null,
        }),
      });
      invalidateTables('tenants', 'room_history');
      setNoteTarget(null);
      setRefreshTick((t) => t + 1);
    } catch (err: any) {
      alert(err?.message || 'Failed to save follow-up note.');
    } finally {
      setSavingNote(false);
    }
  };

  return () => {
      active = false;
    };
  }, [isOpen, roomNum, refreshTick]);

  if (!room) return null;

  const roomTenants = tenants.filter(
    (t) => String(t.roomNumber) === String(roomNum) && t.status !== 'Left'
  );
  const transferOrLeftHistory = historyEntries.filter(
    (h) => h.event_type === 'Moved Out' || h.event_type === 'Transferred'
  );
  const capacity =
    Number(room.capacity) ||
    (room.type?.toLowerCase().includes('double') ? 2 : room.type?.toLowerCase().includes('triple') ? 3 : 1);
  const dbOccupancy = Number((room as any).current_occupancy ?? room.currentOccupancy ?? 0);
  const effectiveOccupied = Math.min(
    capacity,
    room.status === 'Occupied' ? Math.max(roomTenants.length, dbOccupancy, capacity) : Math.max(roomTenants.length, dbOccupancy)
  );
  const vacantBeds = Math.max(0, capacity - effectiveOccupied);
  const isFullyOccupied = vacantBeds === 0;

  const openInlineNoteEditor = (tenant: Tenant) => {
    setNoteTarget(tenant);
    setNoteDate(tenant.followup_date || '');
    setNoteLabel(tenant.followup_label || '');
    setNoteBody(tenant.notes || '');
  };

  const handleSaveRoomNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTarget?.id) return;
    setSavingNote(true);
    try {
      const derivedLabel =
        noteLabel.trim() ||
        (noteDate
          ? new Date(`${noteDate}T00:00:00`).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            })
          : '');
      await apiRequest(`/admin/tenants/${noteTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          followup_date: noteDate || null,
          followup_label: derivedLabel || null,
          notes: noteBody.trim() || null,
        }),
      });
      invalidateTables('tenants', 'room_history');
      setNoteTarget(null);
      setRefreshTick((t) => t + 1);
    } catch (err: any) {
      alert(err?.message || 'Failed to save follow-up note.');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg p-5 sm:p-6 max-h-[85vh] flex flex-col overflow-hidden">
        <DialogHeader className="space-y-1.5 pr-6">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <BedDouble className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-lg sm:text-xl font-bold text-foreground">
                Room #{roomNum}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {room.type || 'Standard Room'} • Floor {room.floor || 1}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Room Quick Info Banner */}
        <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-secondary/50 border border-border">
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Monthly Rent</p>
            <p className="text-base font-bold font-mono text-foreground flex items-center gap-0.5 mt-0.5">
              <IndianRupee className="size-3.5" />
              {Number(room.price || 0).toLocaleString()}
              <span className="text-[11px] font-sans font-normal text-muted-foreground">/bed</span>
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Occupancy Status</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <Badge variant={isFullyOccupied ? 'default' : vacantBeds === capacity ? 'outline' : 'secondary'} className="text-[10px]">
                {effectiveOccupied} / {capacity} Beds Occupied
              </Badge>
            </div>
          </div>
        </div>

        {vacantBeds > 0 ? (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span><strong>{vacantBeds} bed{vacantBeds > 1 ? 's' : ''} vacant</strong> and available for new tenant booking.</span>
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-secondary text-xs text-muted-foreground flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>Room is fully occupied at maximum capacity ({capacity} beds).</span>
          </div>
        )}

        <Separator className="my-1" />

        {/* Current Occupants Section */}
        <div className="space-y-2 flex-1 overflow-y-auto pr-1">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Users className="size-3.5" />
            Current Tenants in Room {roomNum} ({roomTenants.length})
          </h4>

          {roomTenants.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-xl bg-card">
              No tenants currently assigned to this room.
            </div>
          ) : (
            <div className="space-y-2">
              {roomTenants.map((tenant) => {
                const summary = computeTenantBalanceSummary(
                  tenant,
                  currentCalMonth,
                  allPayments,
                  allRoomHistory
                );
                const pendingAmt = summary.totalPending;
                const isCleared = pendingAmt === 0;
                const openInlineNoteEditor = (tenant: Tenant) => {
    setNoteTarget(tenant);
    setNoteDate(tenant.followup_date || '');
    setNoteLabel(tenant.followup_label || '');
    setNoteBody(tenant.notes || '');
  };

  const handleSaveRoomNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTarget?.id) return;
    setSavingNote(true);
    try {
      const derivedLabel =
        noteLabel.trim() ||
        (noteDate
          ? new Date(`${noteDate}T00:00:00`).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            })
          : '');
      await apiRequest(`/admin/tenants/${noteTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          followup_date: noteDate || null,
          followup_label: derivedLabel || null,
          notes: noteBody.trim() || null,
        }),
      });
      invalidateTables('tenants', 'room_history');
      setNoteTarget(null);
      setRefreshTick((t) => t + 1);
    } catch (err: any) {
      alert(err?.message || 'Failed to save follow-up note.');
    } finally {
      setSavingNote(false);
    }
  };

  return (
                <div
                  key={tenant.id}
                  className="p-3 rounded-xl border border-border bg-card hover:bg-accent/50 transition-colors flex items-center justify-between gap-2.5"
                >
                  <div
                    className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
                    onClick={() => onSelectTenant && onSelectTenant(tenant)}
                  >
                    <div className="size-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                      {(tenant.name || 'U').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-xs sm:text-sm text-foreground truncate hover:underline">
                        {tenant.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground font-mono">
                        Rent: ₹{Number(tenant.rentAmount || 0).toLocaleString()} • Status:{' '}
                        <span className={isCleared ? 'text-emerald-600 font-bold' : 'text-amber-600 font-bold'}>
                          {isCleared
                            ? Number(tenant.rentAmount || 0) === 0
                              ? 'Paid (Shared)'
                              : 'Paid'
                            : `₹${pendingAmt.toLocaleString()} Pending`}
                        </span>
                      </p>
                      {(tenant.followup_label || tenant.notes) && (
                        <div className="mt-1 space-y-0.5">
                          {tenant.followup_label && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                              <CalendarClock className="size-2.5" /> Follow-up: {tenant.followup_label}
                            </span>
                          )}
                          {tenant.notes && (
                            <p className="text-[10px] text-muted-foreground italic line-clamp-2">
                              {tenant.notes}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] px-2 gap-1"
                      title="Edit Follow-up Date & Notes"
                      onClick={() => openInlineNoteEditor(tenant)}
                    >
                      <CalendarClock className="size-3" /> Note
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] px-2 gap-1"
                      title="Record Payment"
                      onClick={() => {
                        setPaymentTarget(tenant);
                        setIsRoomPaymentOpen(true);
                      }}
                    >
                      <Plus className="size-3" /> Pay
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] px-2 gap-1"
                      title="Move to Another Room"
                      onClick={() => setMoveTarget(tenant)}
                    >
                      <ArrowRightLeft className="size-3" /> Move
                    </Button>
                    {tenant.phone && (
                      <a
                        href={`https://wa.me/91${tenant.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                          `Hello ${tenant.name}, message from Ashirwad PG regarding Room ${roomNum}...`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 bg-emerald-600/10 text-emerald-600 hover:bg-emerald-600 hover:text-white rounded-lg transition-colors"
                        title="WhatsApp Tenant"
                      >
                        <MessageCircle className="size-3.5" />
                      </a>
                    )}
                    {onSelectTenant && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs px-2"
                        onClick={() => onSelectTenant(tenant)}
                      >
                        Profile
                      </Button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {noteTarget && (
            <form
              onSubmit={handleSaveRoomNote}
              className="mt-3 p-3 rounded-xl border border-amber-500/40 bg-amber-500/5 space-y-2"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">
                  Follow-Up & Notes — {noteTarget.name}
                </p>
                <button
                  type="button"
                  onClick={() => setNoteTarget(null)}
                  className="text-[11px] text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="date"
                  value={noteDate}
                  onChange={(e) => setNoteDate(e.target.value)}
                  className="h-8 px-2 text-xs bg-background border border-border rounded-md"
                  title="Call reminder date"
                />
                <input
                  type="text"
                  placeholder="Label e.g. 7–10th Dec"
                  value={noteLabel}
                  onChange={(e) => setNoteLabel(e.target.value)}
                  className="h-8 px-2 text-xs bg-background border border-border rounded-md"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Call note, promised payment date, reason..."
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                className="w-full p-2 text-xs bg-background border border-border rounded-md resize-y"
              />
              <div className="flex justify-end gap-2">
                <Button type="submit" size="sm" className="h-7 text-xs" disabled={savingNote}>
                  {savingNote ? 'Saving...' : 'Save Note'}
                </Button>
              </div>
            </form>
          )}

          {/* Room History & Previous Tenants */}
          <Separator className="my-3" />
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <History className="size-3.5" />
              Room History & Previous Tenants
              {loadingHistory && <Loader2 className="size-3 animate-spin ml-1" />}
            </h4>

            {roomPastTenants.length === 0 && transferOrLeftHistory.length === 0 && !loadingHistory ? (
              <p className="text-[11px] text-muted-foreground">No tenant move-outs or transfers recorded for Room {roomNum}.</p>
            ) : (
              <div className="space-y-1.5">
                {roomPastTenants.map((pt) => (
                  <div
                    key={`past-${pt.id}`}
                    className="p-2.5 rounded-lg border border-border/80 bg-secondary/30 flex items-center justify-between gap-2"
                  >
                    <div
                      className="min-w-0 cursor-pointer flex-1"
                      onClick={() => onSelectTenant && onSelectTenant(pt)}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-xs text-foreground hover:underline">{pt.name}</span>
                        <Badge variant="outline" className="text-[9px] h-4 px-1.5">Left</Badge>
                        {pt.left_date && (
                          <span className="text-[10px] text-muted-foreground font-mono">Left {pt.left_date}</span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                        Rent: ₹{Number(pt.rentAmount || 0).toLocaleString()}
                        {pt.phone ? ` • ${pt.phone}` : ''}
                      </p>
                      {pt.notes && (
                        <p className="text-[10px] text-muted-foreground italic mt-0.5">{pt.notes}</p>
                      )}
                    </div>
                    {onSelectTenant && (
                      <Button size="sm" variant="ghost" className="h-7 text-[11px] px-2 shrink-0" onClick={() => onSelectTenant(pt)}>
                        History
                      </Button>
                    )}
                  </div>
                ))}

                {transferOrLeftHistory
                  .filter((h) => h.event_type === 'Transferred')
                  .map((tr) => (
                    <div key={`hist-${tr.id}`} className="p-2.5 rounded-lg border border-border/60 bg-secondary/20 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{tr.tenant_name}</span>
                        <Badge variant="secondary" className="text-[9px] h-4 px-1.5">
                          {formatBillingMonth(tr.billing_month)} • Room {tr.from_room} → {tr.to_room}
                        </Badge>
                      </div>
                      {tr.notes && <p className="text-[10px] text-muted-foreground mt-0.5">{tr.notes}</p>}
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Room Rent Payments History */}
          {roomPayments.length > 0 && (
            <>
              <Separator className="my-3" />
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <IndianRupee className="size-3.5" />
                    Room Payment History ({roomPayments.length})
                  </h4>
                  {roomTenants.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] px-2 gap-1"
                      onClick={() => {
                        setPaymentTarget(roomTenants.length === 1 ? roomTenants[0] : null);
                        setIsRoomPaymentOpen(true);
                      }}
                    >
                      <Plus className="size-3" /> Add Payment
                    </Button>
                  )}
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {roomPayments.map((pay) => (
                    <div
                      key={`rp-${pay.id}`}
                      className="p-2 rounded-lg border border-border/60 bg-card flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-foreground">{pay.tenantName}</span>
                          <Badge variant="secondary" className="text-[9px] h-4 px-1.5">
                            {formatBillingMonth(pay.billing_month || pay.date?.substring(0, 7))}
                          </Badge>
                        </div>
                        <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                          {pay.date} • {pay.method}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        +₹{Number(pay.amount || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {(onToggleMaintenance || onDeleteRoom) && effectiveOccupied === 0 && (
            <>
              <Separator className="my-3" />
              <div className="flex flex-wrap items-center justify-end gap-2">
                {onToggleMaintenance && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs gap-1.5"
                    onClick={() => {
                      onToggleMaintenance(room);
                      onClose();
                    }}
                  >
                    <Wrench className="size-3.5" />
                    {room.status === 'Maintenance' ? 'Mark Available' : 'Mark Maintenance'}
                  </Button>
                )}
                {onDeleteRoom && (
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-8 text-xs gap-1.5"
                    onClick={() => {
                      onClose();
                      onDeleteRoom(room);
                    }}
                  >
                    <Trash className="size-3.5" />
                    Delete Room
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>

      <RecordPaymentModal
        isOpen={isRoomPaymentOpen}
        onClose={() => {
          setIsRoomPaymentOpen(false);
          setPaymentTarget(null);
        }}
        preselectedTenant={paymentTarget}
        tenantsList={roomTenants}
        onSaved={() => setRefreshTick((n) => n + 1)}
      />

      <MoveRoomModal
        isOpen={!!moveTarget}
        onClose={() => setMoveTarget(null)}
        tenant={moveTarget}
        onMoved={() => setRefreshTick((n) => n + 1)}
      />
    </Dialog>
  );
};

export default RoomDetailsModal;
