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
import { Loader2 } from 'lucide-react';
import { Payment, Tenant } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';
import { formatBillingMonthShort, getPaymentBillingMonth } from '../lib/balances';
import { currentCycleMonth, cycleLabel, joinDateOf, longDate, nextDueDate, ordinal, todayIST } from '../lib/billing';
import { toast } from '../lib/toast';

export interface JoinDateChange {
  notCharged: string[];
  keptPaid: string[];
  chargedAgain: string[];
}

interface JoiningDateSheetProps {
  isOpen: boolean;
  onClose: () => void;
  tenant: Tenant | null;
  /** The tenant's payments, to say which months keep what was paid. */
  payments: Payment[];
  onSaved?: (updated: Tenant | null) => void;
}

const months = (list: string[]) => list.map(formatBillingMonthShort).join(', ');

/** What saving the new date did, in one line for a toast. */
export function joinDateChangeText(name: string, change: JoinDateChange | null | undefined): string {
  const parts: string[] = [`Joining date saved for ${name}.`];
  if (change?.notCharged.length) parts.push(`No rent now for ${months(change.notCharged)}.`);
  if (change?.chargedAgain.length) parts.push(`Rent is back for ${months(change.chargedAgain)}.`);
  if (change?.keptPaid.length) parts.push(`${months(change.keptPaid)} kept as paid.`);
  return parts.join(' ');
}

const JoiningDateSheet: React.FC<JoiningDateSheetProps> = ({ isOpen, onClose, tenant, payments, onSaved }) => {
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen && tenant) {
      setDate(joinDateOf(tenant));
      setError('');
    }
  }, [isOpen, tenant]);

  const preview = useMemo(() => {
    if (!tenant || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const draft = { joinDate: date };
    const today = todayIST();
    const running = currentCycleMonth(draft, today);
    const oldMonth = joinDateOf(tenant).slice(0, 7);
    const newMonth = date.slice(0, 7);
    const paidMonths = new Set(
      payments.filter((p) => (p.type || 'Rent') === 'Rent').map((p) => getPaymentBillingMonth(p))
    );
    const earlierPaid =
      oldMonth && newMonth > oldMonth
        ? Array.from(paidMonths).filter((m) => m && m < newMonth).sort()
        : [];
    return {
      day: Number(date.slice(8, 10)),
      runningLabel: date > today ? '' : cycleLabel(draft, running),
      nextDue: nextDueDate(draft, today),
      laterMonth: Boolean(oldMonth) && newMonth > oldMonth,
      earlierMonth: Boolean(oldMonth) && newMonth < oldMonth,
      earlierPaid,
    };
  }, [date, tenant, payments]);

  if (!tenant) return null;
  const unchanged = date === joinDateOf(tenant);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Pick the day they joined.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await apiRequest<{ tenant?: Tenant | null; joinDateChange?: JoinDateChange | null }>(
        `/admin/tenants/${tenant.id}`,
        { method: 'PATCH', body: JSON.stringify({ joinDate: date }) }
      );
      invalidateTables('tenants', 'room_history');
      toast(joinDateChangeText(tenant.name, res?.joinDateChange));
      onSaved?.(res?.tenant ?? null);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save the joining date.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <BottomSheetContent desktopMaxWidth="sm:max-w-[440px]">
        <BottomSheetHeader
          eyebrow={tenant.roomNumber ? `Room ${tenant.roomNumber}` : 'No room'}
          title="Joining date"
          description={`${tenant.name}'s rent months start on this day.`}
        />
        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
          <BottomSheetBody>
            <div className="space-y-2">
              <Label htmlFor="join-date">Joined Ashirwad PG on</Label>
              <Input
                id="join-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-12 text-base"
                required
              />
            </div>

            {preview && (
              <div className="rounded-2xl bg-secondary/60 p-4 space-y-1.5 text-sm">
                <p className="font-medium text-foreground">Rent due on the {ordinal(preview.day)} of every month</p>
                {preview.runningLabel && (
                  <p className="text-muted-foreground">This month runs {preview.runningLabel}.</p>
                )}
                <p className="text-muted-foreground">Next rent due {longDate(preview.nextDue)}.</p>
              </div>
            )}

            {preview?.laterMonth && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Months before {formatBillingMonthShort(date.slice(0, 7))} stop being charged
                {preview.earlierPaid.length > 0
                  ? `, except ${months(preview.earlierPaid)}, which ${preview.earlierPaid.length === 1 ? 'has' : 'have'} a payment and stay${preview.earlierPaid.length === 1 ? 's' : ''} as recorded.`
                  : '.'}
              </p>
            )}
            {preview?.earlierMonth && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                No new dues are added for months before the app's records. Payments already recorded keep their
                months.
              </p>
            )}
            {preview && !preview.laterMonth && !preview.earlierMonth && !unchanged && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Payments already recorded keep their months. Only the due day changes.
              </p>
            )}

            {error && <p className="text-sm text-destructive">{error}</p>}
          </BottomSheetBody>
          <BottomSheetFooter className="flex gap-2">
            <Button type="button" variant="outline" className="h-11 flex-1 rounded-xl" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || unchanged} className="h-11 flex-1 rounded-xl">
              {saving && <Loader2 className="size-4 animate-spin" />}
              Save date
            </Button>
          </BottomSheetFooter>
        </form>
      </BottomSheetContent>
    </BottomSheet>
  );
};

export default JoiningDateSheet;
