import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowRightLeft, Loader2 } from 'lucide-react';
import { Room, Tenant } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';
import { DEFAULT_RENT_RATES, RentChoice, RentRates, choiceFromTenant, loadRentRates } from '../lib/rent';
import RentFields from './RentFields';

interface MoveRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenant: Tenant | null;
  onMoved?: (updated: Tenant) => void;
}

const MoveRoomModal: React.FC<MoveRoomModalProps> = ({
  isOpen,
  onClose,
  tenant,
  onMoved,
}) => {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [toRoomNumber, setToRoomNumber] = useState('');
  const [rates, setRates] = useState<RentRates>(DEFAULT_RENT_RATES);
  const [rentChoice, setRentChoice] = useState<RentChoice>({ occupancy: 'bed', usesGeyser: false, customRent: '' });
  const [effectiveMonth, setEffectiveMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [moveCurrentMonthPayments, setMoveCurrentMonthPayments] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !tenant) return;
    setError('');
    setToRoomNumber('');
    // The rent follows the new room unless a custom rent is typed.
    setRentChoice({ ...choiceFromTenant(tenant), customRent: '' });
    loadRentRates().then(setRates);
    setEffectiveMonth(new Date().toISOString().slice(0, 7));
    setMoveCurrentMonthPayments(true);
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
          .filter((r) => String(r.number) !== String(tenant.roomNumber || ''))
          .sort((a, b) => Number(a.number) - Number(b.number));
        setRooms(mapped);
      })
      .catch((err) => setError(err?.message || 'Could not load rooms.'))
      .finally(() => setLoadingRooms(false));
  }, [isOpen, tenant]);

  if (!tenant) return null;

  const handleMove = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!toRoomNumber.trim()) {
      setError('Select a destination room.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ tenant: Tenant }>(
        `/admin/tenants/${tenant.id}/move-room`,
        {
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
        }
      );
      invalidateTables('tenants', 'rooms', 'room_history', 'payments');
      if (onMoved && res?.tenant) onMoved(res.tenant);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to move tenant.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-semibold">
            <ArrowRightLeft className="size-4 text-primary" />
            Move Room / Bed
          </DialogTitle>
          <DialogDescription className="text-xs">
            Move <strong>{tenant.name}</strong> from Room #{tenant.roomNumber || 'None'} to another room. All profile details, KYC documents, and past payment receipts remain linked automatically.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleMove} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Destination Room *</Label>
            <select
              required
              value={toRoomNumber}
              onChange={(e) => {
                const val = e.target.value;
                setToRoomNumber(val);
                const selected = rooms.find((r) => String(r.number) === val);
                if (selected && selected.type !== 'Double') setRentChoice((c) => ({ ...c, occupancy: 'bed' }));
              }}
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">
                {loadingRooms ? 'Loading rooms...' : 'Select destination room...'}
              </option>
              {rooms.map((r) => {
                const occ = r.currentOccupancy || 0;
                const cap = r.capacity || 1;
                const availText =
                  occ === 0
                    ? 'Vacant'
                    : occ < cap
                    ? `${cap - occ} bed free`
                    : 'Full';
                return (
                  <option key={r.id} value={r.number}>
                    Room {r.number} — {r.type} ({occ}/{cap} • {availText}) — ₹{r.price}
                  </option>
                );
              })}
            </select>
          </div>

          {toRoomNumber && (
            <RentFields
              roomType={rooms.find((r) => String(r.number) === toRoomNumber)?.type}
              value={rentChoice}
              onChange={setRentChoice}
              rates={rates}
            />
          )}

          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5">
              <Label>Effective Month</Label>
              <Input
                type="month"
                required
                value={effectiveMonth}
                onChange={(e) => setEffectiveMonth(e.target.value)}
              />
            </div>
          </div>

          <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={moveCurrentMonthPayments}
              onChange={(e) => setMoveCurrentMonthPayments(e.target.checked)}
              className="mt-0.5 rounded border-input"
            />
            <span>
              Also update any {effectiveMonth} rent payment records for this tenant to the new room number (previous months keep old room history)
            </span>
          </label>

          <div className="space-y-1.5">
            <Label>Transfer Note (Optional)</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Shifted to vacant bed in 139"
            />
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              Confirm Move
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default MoveRoomModal;
