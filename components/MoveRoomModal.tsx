import React, { useEffect, useMemo, useState } from 'react';
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetBody,
  BottomSheetFooter,
} from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowRightLeft, DoorOpen, Loader2, Repeat2 } from 'lucide-react';
import { Room, Tenant } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';
import { useSupabase } from '../hooks/useSupabase';
import { DEFAULT_RENT_RATES, RentChoice, RentRates, choiceFromTenant, loadRentRates } from '../lib/rent';
import { toast } from '../lib/toast';
import RentFields from './RentFields';
import { cycleLabel, cycleMonthOn, todayIST } from '../lib/billing';

export type RoomEditMode = 'move' | 'swap' | 'out';

interface MoveRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenant: Tenant | null;
  /** Which tab the sheet opens on. */
  initialMode?: RoomEditMode;
  /** Called with the tenant's updated profile (null if it could not be read back). */
  onMoved?: (updated: Tenant | null) => void;
}

const MODES: { id: RoomEditMode; label: string; icon: React.ElementType }[] = [
  { id: 'move', label: 'Move', icon: ArrowRightLeft },
  { id: 'swap', label: 'Swap', icon: Repeat2 },
  { id: 'out', label: 'Move out', icon: DoorOpen },
];

const todayIso = () => todayIST();
const thisMonth = () => new Date().toISOString().slice(0, 7);
const monthLabel = (isoDate: string) => {
  if (!/^\d{4}-\d{2}/.test(isoDate)) return 'that month';
  const [y, m] = isoDate.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
};

const inputClass = 'w-full h-11 rounded-xl border border-input bg-background px-3 text-sm';

/**
 * Edit where a tenant lives: move to another room, swap rooms with another tenant, or move out
 * (marked Left). Their profile, documents, payments and past months stay as they are.
 */
const MoveRoomModal: React.FC<MoveRoomModalProps> = ({ isOpen, onClose, tenant, initialMode = 'move', onMoved }) => {
  const { data: allTenants } = useSupabase<Tenant>('tenants');
  const [mode, setMode] = useState<RoomEditMode>(initialMode);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [toRoomNumber, setToRoomNumber] = useState('');
  const [swapWithId, setSwapWithId] = useState('');
  const [rates, setRates] = useState<RentRates>(DEFAULT_RENT_RATES);
  const [rentChoice, setRentChoice] = useState<RentChoice>({ occupancy: 'bed', usesGeyser: false, customRent: '' });
  const [effectiveMonth, setEffectiveMonth] = useState(thisMonth);
  const [moveCurrentMonthPayments, setMoveCurrentMonthPayments] = useState(true);
  const [leftDate, setLeftDate] = useState(todayIso);
  const [chargeLeftMonth, setChargeLeftMonth] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !tenant) return;
    setMode(initialMode);
    setError('');
    setToRoomNumber('');
    setSwapWithId('');
    // The rent follows the new room unless a custom rent is typed.
    setRentChoice({ ...choiceFromTenant(tenant), customRent: '' });
    loadRentRates().then(setRates);
    setEffectiveMonth(thisMonth());
    setMoveCurrentMonthPayments(true);
    setLeftDate(todayIso());
    setChargeLeftMonth(true);
    setNotes('');
    setLoadingRooms(true);
    apiRequest<{ data: any[] }>('/admin/table?name=rooms')
      .then((res) => {
        const mapped: Room[] = (res?.data || [])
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
          .sort((a: Room, b: Room) => Number(a.number) - Number(b.number));
        setRooms(mapped);
      })
      .catch((err) => setError(err?.message || 'Could not load rooms.'))
      .finally(() => setLoadingRooms(false));
  }, [isOpen, tenant, initialMode]);

  const fromRoom = String(tenant?.roomNumber || '');
  const otherRooms = useMemo(() => rooms.filter((r) => String(r.number) !== fromRoom), [rooms, fromRoom]);

  // Tenants still in the PG, in a room other than this tenant's, sorted by room.
  const swapCandidates = useMemo(
    () =>
      allTenants
        .filter(
          (t) =>
            t.status !== 'Left' &&
            String(t.id) !== String(tenant?.id) &&
            Boolean(t.roomNumber) &&
            String(t.roomNumber) !== fromRoom &&
            (t as any).application_status !== 'pending'
        )
        .sort(
          (a, b) =>
            Number(a.roomNumber) - Number(b.roomNumber) || String(a.name || '').localeCompare(String(b.name || ''))
        ),
    [allTenants, tenant, fromRoom]
  );
  const swapWith = swapCandidates.find((t) => String(t.id) === swapWithId) || null;

  if (!tenant) return null;
  const isLeft = tenant.status === 'Left';
  // Their own rent month running on the day they leave (it starts on their joining day).
  const leftCycle = /^\d{4}-\d{2}-\d{2}$/.test(leftDate)
    ? `${monthLabel(cycleMonthOn(tenant, leftDate))} (${cycleLabel(tenant, cycleMonthOn(tenant, leftDate))})`
    : 'that month';

  const finish = (updated: Tenant | null, message: string) => {
    invalidateTables('tenants', 'rooms', 'room_history', 'payments', 'applications');
    toast.success(message);
    onMoved?.(updated);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (mode === 'move') {
        if (!toRoomNumber.trim()) throw new Error('Pick the room to move to.');
        const res = await apiRequest<{ tenant: Tenant }>(`/admin/tenants/${tenant.id}/move-room`, {
          method: 'POST',
          body: JSON.stringify({
            toRoomNumber: toRoomNumber.trim(),
            newRentAmount: rentChoice.customRent.trim() ? Number(rentChoice.customRent) : undefined,
            occupancy: rentChoice.occupancy,
            uses_geyser: rentChoice.usesGeyser,
            effectiveMonth,
            moveCurrentMonthPayments,
            notes: notes.trim() || undefined,
          }),
        });
        finish(res?.tenant || null, `${tenant.name} moved to Room ${toRoomNumber.trim()}`);
      } else if (mode === 'swap') {
        if (!swapWith) throw new Error('Pick who to swap rooms with.');
        const res = await apiRequest<{ tenants: Tenant[] }>(`/admin/tenants/swap`, {
          method: 'POST',
          body: JSON.stringify({
            tenantId: tenant.id,
            otherTenantId: swapWith.id,
            effectiveMonth,
            moveCurrentMonthPayments,
            notes: notes.trim() || undefined,
          }),
        });
        const mine = (res?.tenants || []).find((t) => String(t.id) === String(tenant.id)) || null;
        finish(mine, `${tenant.name} and ${swapWith.name} swapped rooms`);
      } else {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(leftDate)) throw new Error('Pick the date they left.');
        const res = await apiRequest<{ tenant: Tenant }>(`/admin/tenants/${tenant.id}/move-out`, {
          method: 'POST',
          body: JSON.stringify({ leftDate, chargeLeftMonth, notes: notes.trim() || undefined }),
        });
        finish(res?.tenant || null, `${tenant.name} moved out of Room ${fromRoom || '?'}`);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not save this change.');
    } finally {
      setSaving(false);
    }
  };

  const submitLabel = mode === 'move' ? 'Move tenant' : mode === 'swap' ? 'Swap rooms' : 'Move out';

  const monthAndPayments = (
    <>
      <div className="space-y-1.5">
        <Label>From month</Label>
        <Input
          type="month"
          required
          value={effectiveMonth}
          onChange={(e) => setEffectiveMonth(e.target.value)}
          className="h-11 rounded-xl"
        />
        <p className="text-xs text-muted-foreground">Earlier months keep the room they were billed in.</p>
      </div>
      <label className="flex items-start gap-2.5 text-sm text-muted-foreground cursor-pointer">
        <input
          type="checkbox"
          checked={moveCurrentMonthPayments}
          onChange={(e) => setMoveCurrentMonthPayments(e.target.checked)}
          className="mt-1 size-4 rounded border-input"
        />
        <span>Show this month's payments under the new room too</span>
      </label>
    </>
  );

  return (
    <BottomSheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <BottomSheetContent>
        <BottomSheetHeader
          eyebrow={fromRoom ? `Room ${fromRoom}` : 'No room'}
          title={tenant.name}
          description="Profile, documents and payments stay with them."
        />

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <BottomSheetBody>
            {isLeft ? (
              <p className="p-4 rounded-2xl bg-secondary text-sm text-muted-foreground">
                {tenant.name} has already left{tenant.left_date ? ` (${tenant.left_date})` : ''}.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-secondary/60" role="tablist">
                  {MODES.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={mode === id}
                      onClick={() => {
                        setMode(id);
                        setError('');
                      }}
                      className={`h-10 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                        mode === id
                          ? id === 'out'
                            ? 'bg-background shadow text-destructive'
                            : 'bg-background shadow text-foreground'
                          : 'text-muted-foreground'
                      }`}
                    >
                      <Icon className="size-4" />
                      {label}
                    </button>
                  ))}
                </div>

                {mode === 'move' && (
                  <>
                    <div className="space-y-1.5">
                      <Label>Move to room</Label>
                      <select
                        required
                        value={toRoomNumber}
                        onChange={(e) => {
                          const val = e.target.value;
                          setToRoomNumber(val);
                          const selected = otherRooms.find((r) => String(r.number) === val);
                          if (selected && selected.type !== 'Double') setRentChoice((c) => ({ ...c, occupancy: 'bed' }));
                        }}
                        className={inputClass}
                      >
                        <option value="">{loadingRooms ? 'Loading rooms...' : 'Pick a room'}</option>
                        {otherRooms.map((r) => {
                          const occ = r.currentOccupancy || 0;
                          const cap = r.capacity || 1;
                          const free = occ === 0 ? 'vacant' : occ < cap ? `${cap - occ} bed free` : 'full';
                          return (
                            <option key={r.id} value={r.number}>
                              Room {r.number} · {r.type} · {free}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {toRoomNumber && (
                      <RentFields
                        roomType={otherRooms.find((r) => String(r.number) === toRoomNumber)?.type}
                        value={rentChoice}
                        onChange={setRentChoice}
                        rates={rates}
                      />
                    )}
                    {monthAndPayments}
                  </>
                )}

                {mode === 'swap' && (
                  <>
                    <div className="space-y-1.5">
                      <Label>Swap rooms with</Label>
                      <select
                        required
                        value={swapWithId}
                        onChange={(e) => setSwapWithId(e.target.value)}
                        className={inputClass}
                      >
                        <option value="">Pick a tenant</option>
                        {swapCandidates.map((t) => (
                          <option key={String(t.id)} value={String(t.id)}>
                            Room {t.roomNumber} · {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {swapWith && (
                      <div className="p-3.5 rounded-2xl bg-secondary/60 text-sm space-y-1">
                        <p>
                          <strong>{tenant.name}</strong> goes to Room {swapWith.roomNumber}
                        </p>
                        <p>
                          <strong>{swapWith.name}</strong> goes to Room {fromRoom || '?'}
                        </p>
                        <p className="text-xs text-muted-foreground pt-1">
                          Each keeps their geyser and any custom rent. Rent is worked out again for the new room.
                        </p>
                      </div>
                    )}
                    {monthAndPayments}
                  </>
                )}

                {mode === 'out' && (
                  <>
                    <div className="space-y-1.5">
                      <Label>Left on</Label>
                      <Input
                        type="date"
                        required
                        value={leftDate}
                        onChange={(e) => setLeftDate(e.target.value)}
                        className="h-11 rounded-xl"
                      />
                    </div>
                    <label className="flex items-start gap-2.5 text-sm text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={chargeLeftMonth}
                        onChange={(e) => setChargeLeftMonth(e.target.checked)}
                        className="mt-1 size-4 rounded border-input"
                      />
                      <span>Charge rent for {leftCycle}</span>
                    </label>
                    <p className="p-3.5 rounded-2xl bg-secondary/60 text-sm text-muted-foreground">
                      {tenant.name} moves to Past tenants and Room {fromRoom || '?'} frees up. Earlier months and any
                      dues stay on their profile. No rent is charged after {leftCycle}.
                    </p>
                  </>
                )}

                <div className="space-y-1.5">
                  <Label>Note (optional)</Label>
                  <Input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={mode === 'out' ? 'e.g. Went home' : 'e.g. Wanted a ground floor room'}
                    className="h-11 rounded-xl"
                  />
                </div>

                {error && <p className="text-sm text-destructive">{error}</p>}
              </>
            )}
          </BottomSheetBody>

          {!isLeft && (
            <BottomSheetFooter className="flex gap-2">
              <Button type="button" variant="outline" className="h-11 flex-1 rounded-xl" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                variant={mode === 'out' ? 'destructive' : 'default'}
                className="h-11 flex-1 rounded-xl"
              >
                {saving && <Loader2 className="size-4 animate-spin" />}
                {submitLabel}
              </Button>
            </BottomSheetFooter>
          )}
        </form>
      </BottomSheetContent>
    </BottomSheet>
  );
};

export default MoveRoomModal;
