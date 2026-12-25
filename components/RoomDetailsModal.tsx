import { Choices, rupees } from './OwnerInsights';
import { Entry } from './OwnerWorkspace';
import React, { useEffect, useState } from 'react';
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetBody,
  BottomSheetFooter,
} from '@/components/ui/bottom-sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Users, IndianRupee, MessageCircle, CheckCircle2, AlertCircle, History, Loader2, Plus, ArrowRightLeft, CalendarClock, Wrench, Trash, Pencil } from 'lucide-react';
import { Room, Tenant, Payment, RoomHistoryEntry } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';
import { useSupabase } from '../hooks/useSupabase';
import { useAuth } from '../context/AuthContext';
import { computeTenantBalanceSummary } from '../lib/balances';
import RecordPaymentModal from './RecordPaymentModal';
import MoveRoomModal from './MoveRoomModal';
import EditPaymentSheet from './EditPaymentSheet';
import { toast } from '../lib/toast';

const formatBillingMonth = (ym?: string | null) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' });
};

import AddTenantModal from './AddTenantModal';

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
  const { isDemo, role } = useAuth();
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const { data: allPayments } = useSupabase<Payment>('payments');
  const { data: allRoomHistory } = useSupabase<RoomHistoryEntry>('room_history');
  const [panel, setPanel] = useState('Overview');
  useEffect(() => { setPanel('Overview'); }, [room?.id,isOpen]);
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
  const [editingPay, setEditingPay] = useState<{ payment: Payment; remove: boolean } | null>(null);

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
    if (isDemo) {
      setHistoryEntries(
        allRoomHistory.filter((h) => String(h.room_number) === roomNum)
      );
      setRoomPastTenants(
        tenants.filter((t) => String(t.roomNumber) === roomNum && t.status === 'Left')
      );
      setRoomPayments(
        allPayments.filter(
          (p) =>
            String(p.room_number || '') === roomNum ||
            tenants.some((t) => String(t.roomNumber) === roomNum && String(t.id) === String(p.tenantId))
        )
      );
      setLoadingHistory(false);
      return;
    }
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

    return () => {
      active = false;
    };
  }, [isOpen, roomNum, refreshTick, isDemo]);

  if (addingTo) return <AddTenantModal isOpen initialRoom={addingTo} onClose={() => setAddingTo(null)} />;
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
      toast(err?.message || 'Failed to save follow-up note.');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <BottomSheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <BottomSheetContent className="workspace-sheet h-[88dvh]" desktopMaxWidth="sm:max-w-[540px]">
        <BottomSheetHeader
          eyebrow={`${room.type || 'Standard Room'} · Floor ${room.floor ?? 1}`}
          title={`Room ${roomNum}`}
          description={`${effectiveOccupied} of ${capacity} bed${capacity === 1 ? '' : 's'} occupied`}
        />

        <BottomSheetBody className="pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {/* Room Quick Info Banner */}
          <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-[var(--lavender-soft)] dark:bg-[#1E1C2E]">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-muted-foreground">
                Monthly rent
              </p>
              <p className="mt-1 text-xl sm:text-2xl font-semibold tracking-tight tabular-nums text-foreground truncate">
                ₹{Number(room.price || 0).toLocaleString('en-IN')}
                <span className="text-xs font-normal text-muted-foreground ml-0.5">/bed</span>
              </p>
            </div>
            <div className="min-w-0 flex flex-col justify-between items-start sm:items-end">
              <p className="text-xs font-semibold text-muted-foreground">
                Occupancy
              </p>
              <Badge
                variant={isFullyOccupied ? 'default' : vacantBeds === capacity ? 'outline' : 'secondary'}
                className="mt-1.5 text-xs rounded-full px-2.5"
              >
                {effectiveOccupied} / {capacity} Occupied
              </Badge>
            </div>
          </div>

          <div aria-hidden="true" className="flex gap-1.5">
            {Array.from({length: capacity}, (_, i) => (
              <span key={i} className={'flex-1 h-2 rounded-full ' + (i < effectiveOccupied ? 'bg-emerald-600' : 'bg-secondary border border-border')} />
            ))}
          </div>
          {room.status === 'Maintenance' ? <p className="text-sm">Under maintenance · unavailable for booking</p> : vacantBeds > 0 ? (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                <strong>{vacantBeds} bed{vacantBeds > 1 ? 's' : ''} vacant</strong> and available for booking.
              </span>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-secondary text-xs text-muted-foreground flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" />
              <span>Room is at full capacity ({capacity} beds).</span>
            </div>
          )}
          {role === 'owner' && !isDemo && room.status !== 'Maintenance' && vacantBeds > 0 && (
            <Button className="w-full min-h-11 rounded-xl" onClick={() => {
              setAddingTo(String(room.number));
              onClose();
            }}>Add tenant to Room {room.number}</Button>
          )}

          <Choices label="Room details" options={['Overview','History','Payments']} value={panel} onChange={setPanel}/>
          {panel === 'Overview' && <>
          <h3 className="list-heading">Bed assignments<span>{effectiveOccupied} occupied</span></h3>
          {roomTenants.length > 0 && <div className="paper entries">
            {roomTenants.map(t => <Entry initial key={t.id} title={t.name} detail={t.occupancy === 'whole_room' ? 'Whole room' : 'Monthly rent'}
              amount={rupees(Number(t.rentAmount || 0))} onClick={onSelectTenant ? () => onSelectTenant(t) : undefined}/>)}
          </div>}
          {roomPayments.length > 0 && <>
            <h3 className="list-heading">Payment activity<button className="text-sm" onClick={() => setPanel('Payments')}>History ›</button></h3>
            <div className="paper entries">{[...roomPayments].sort((a,b) => b.date.localeCompare(a.date)).slice(0,2).map(pay =>
              <Entry key={pay.id} title={pay.tenantName} detail={pay.date+' · '+pay.method} amount={'+'+rupees(Number(pay.amount))}/>)}</div>
          </>}
          <details className="paper" open={roomTenants.length === 0}>
            <summary className="font-semibold cursor-pointer">Resident actions</summary>
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
              <Users className="size-3.5" />
              Current Tenants in Room {roomNum} ({roomTenants.length})
            </h4>

            {roomTenants.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-2xl bg-card">
                No tenants currently assigned to this room.
              </div>
            ) : (
              <div className="space-y-2.5">
                {roomTenants.map((tenant) => {
                  const summary = computeTenantBalanceSummary(
                    tenant,
                    currentCalMonth,
                    allPayments,
                    allRoomHistory
                  );
                  const pendingAmt = summary.totalPending;
                  const isCleared = pendingAmt === 0;

                  return (
                    <div
                      key={tenant.id}
                      className="p-3.5 rounded-2xl border border-border/80 bg-card flex flex-col gap-3"
                    >
                      <button
                        type="button"
                        className="flex items-start justify-between gap-3 w-full text-left min-w-0"
                        onClick={() => onSelectTenant && onSelectTenant(tenant)}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="size-9 rounded-full bg-[var(--lavender)] text-[var(--lavender-foreground)] flex items-center justify-center font-semibold text-xs shrink-0">
                            {(tenant.name || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-sm text-foreground truncate">
                              {tenant.name}
                            </p>
                            <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                              Rent ₹{Number(tenant.rentAmount || 0).toLocaleString('en-IN')}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p
                            className={`text-sm font-semibold tabular-nums ${
                              isCleared
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {isCleared ? '₹0' : `₹${pendingAmt.toLocaleString('en-IN')}`}
                          </p>
                          <p
                            className={`text-xs font-medium ${
                              isCleared
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {isCleared
                              ? Number(tenant.rentAmount || 0) === 0
                                ? 'Shared'
                                : 'Paid'
                              : 'Pending'}
                          </p>
                        </div>
                      </button>

                      {(tenant.followup_label || tenant.notes) && (
                        <div className="space-y-1 pl-11">
                          {tenant.followup_label && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold">
                              <CalendarClock className="size-2.5" /> Follow-up: {tenant.followup_label}
                            </span>
                          )}
                          {tenant.notes && (
                            <p className="text-xs text-muted-foreground italic line-clamp-2">
                              {tenant.notes}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/60">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs px-2.5 gap-1 rounded-xl"
                          title="Edit Follow-up Date & Notes"
                          onClick={() => openInlineNoteEditor(tenant)}
                        >
                          <CalendarClock className="size-3.5" /> Note
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs px-2.5 gap-1 rounded-xl"
                          title="Record Payment"
                          onClick={() => {
                            setPaymentTarget(tenant);
                            setIsRoomPaymentOpen(true);
                          }}
                        >
                          <Plus className="size-3.5" /> Pay
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs px-2.5 gap-1 rounded-xl"
                          title="Move, swap or move out"
                          onClick={() => setMoveTarget(tenant)}
                        >
                          <ArrowRightLeft className="size-3.5" /> Edit room
                        </Button>
                        {tenant.phone && (
                          <a
                            href={`https://wa.me/91${tenant.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                              `Hello ${tenant.name}, message from Ashirwad PG regarding Room ${roomNum}...`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="size-8 bg-emerald-600/10 text-emerald-600 hover:bg-emerald-600 hover:text-white rounded-xl inline-flex items-center justify-center transition-colors"
                            title="WhatsApp Tenant"
                            aria-label={`WhatsApp ${tenant.name}`}
                          >
                            <MessageCircle className="size-4" />
                          </a>
                        )}
                        {onSelectTenant && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs px-2.5 ml-auto rounded-xl"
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
                  className="text-xs text-muted-foreground hover:text-foreground"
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
          </div>

          </details>
          </>}
          {panel === 'History' && <>

          <Separator className="my-3" />
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
              <History className="size-3.5" />
              Room History & Previous Tenants
              {loadingHistory && <Loader2 className="size-3 animate-spin ml-1" />}
            </h4>

            {roomPastTenants.length === 0 && transferOrLeftHistory.length === 0 && !loadingHistory ? (
              <p className="text-xs text-muted-foreground">No tenant move-outs or transfers recorded for Room {roomNum}.</p>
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
                        <Badge variant="outline" className="text-xs h-4 px-1.5">Left</Badge>
                        {pt.left_date && (
                          <span className="text-xs text-muted-foreground font-mono">Left {pt.left_date}</span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground font-mono mt-0.5">
                        Rent: ₹{Number(pt.rentAmount || 0).toLocaleString()}
                        {pt.phone ? ` • ${pt.phone}` : ''}
                      </p>
                      {pt.notes && (
                        <p className="text-xs text-muted-foreground italic mt-0.5">{pt.notes}</p>
                      )}
                    </div>
                    {onSelectTenant && (
                      <Button size="sm" variant="ghost" className="h-7 text-xs px-2 shrink-0" onClick={() => onSelectTenant(pt)}>
                        History
                      </Button>
                    )}
                  </div>
                ))}

                {transferOrLeftHistory
                  .filter((h) => h.event_type === 'Transferred')
                  .map((tr) => (
                    <div key={`hist-${tr.id}`} className="p-2.5 rounded-lg border border-border/60 bg-secondary/20 text-xs">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-semibold text-foreground">{tr.tenant_name}</span>
                        <Badge variant="secondary" className="text-xs h-4 px-1.5">
                          {formatBillingMonth(tr.billing_month)} • Room {tr.from_room} → {tr.to_room}
                        </Badge>
                      </div>
                      {tr.notes && <p className="text-xs text-muted-foreground mt-0.5">{tr.notes}</p>}
                    </div>
                  ))}
              </div>
            )}
          </div>

          </>}
          {panel === 'Payments' && <>
          {!roomPayments.length && <p className="paper">{loadingHistory ? 'Loading payments…' : 'No payments recorded.'}</p>}
          {roomPayments.length > 0 && (
            <>
              <Separator className="my-3" />
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                    <IndianRupee className="size-3.5" />
                    Room Payment History ({roomPayments.length})
                  </h4>
                  {roomTenants.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs px-2 gap-1"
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
                      className="p-2.5 rounded-xl border border-border/60 bg-card flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-foreground truncate">{pay.tenantName}</span>
                          <Badge variant="secondary" className="text-xs h-4 px-1.5">
                            {formatBillingMonth(pay.billing_month || pay.date?.substring(0, 7))}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                          {pay.date} • {pay.method}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mr-1">
                          +₹{Number(pay.amount || 0).toLocaleString('en-IN')}
                        </span>
                        {!isDemo && pay.id && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditingPay({ payment: pay, remove: false })}
                              title="Edit payment"
                              aria-label="Edit payment"
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                            >
                              <Pencil className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPay({ payment: pay, remove: true })}
                              title="Remove payment"
                              aria-label="Remove payment"
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            >
                              <Trash className="size-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          </>}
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
        </BottomSheetBody>
        {roomTenants.length > 0 && <BottomSheetFooter className="sheet-actions">
          <button onClick={() => { setPaymentTarget(roomTenants.length === 1 ? roomTenants[0] : null); setIsRoomPaymentOpen(true); }}>Record payment</button>
        </BottomSheetFooter>}
      </BottomSheetContent>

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

      <EditPaymentSheet
        payment={editingPay?.payment || null}
        startWithRemove={!!editingPay?.remove}
        onClose={() => setEditingPay(null)}
        onChanged={() => setRefreshTick((n) => n + 1)}
      />

      <MoveRoomModal
        isOpen={!!moveTarget}
        onClose={() => setMoveTarget(null)}
        tenant={moveTarget}
        onMoved={() => setRefreshTick((n) => n + 1)}
      />
    </BottomSheet>
  );
};

export default RoomDetailsModal;
