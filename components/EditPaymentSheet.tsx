import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar, Check, ChevronDown, Loader2, Trash2 } from 'lucide-react';
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetBody,
  BottomSheetFooter,
} from '@/components/ui/bottom-sheet';
import { Payment } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { toast } from '../lib/toast';

const PAYMENT_MODES = ['UPI (YES BANK)', 'UPI (SBI)', 'Cash', 'UPI', 'Bank Transfer', 'Card'];
const PAYMENT_TYPES: Payment['type'][] = ['Rent', 'Security Deposit', 'Bill', 'Other'];

const monthLabel = (ym?: string | null) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return null;
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' });
};

interface EditPaymentSheetProps {
  /** The payment to change. The sheet is open while this is set. */
  payment: Payment | null;
  onClose: () => void;
  /** Open straight on the "remove this payment?" question. */
  startWithRemove?: boolean;
  /** Called after a save or a removal went through. */
  onChanged?: (result: { updated?: Payment; deletedId?: Payment['id'] }) => void;
}

/**
 * Owner-only sheet to fix or remove a recorded payment from any month. Dues are worked out
 * from the payments list, so they follow as soon as the tables reload.
 */
const EditPaymentSheet: React.FC<EditPaymentSheetProps> = ({
  payment,
  onClose,
  startWithRemove = false,
  onChanged,
}) => {
  const { isDemo } = useAuth();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [billingMonth, setBillingMonth] = useState('');
  const [method, setMethod] = useState('');
  const [type, setType] = useState<Payment['type']>('Rent');
  const [notes, setNotes] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!payment) return;
    setAmount(String(payment.amount ?? ''));
    setDate(String(payment.date || '').slice(0, 10));
    setBillingMonth(payment.billing_month || String(payment.date || '').slice(0, 7));
    setMethod(payment.method || 'Cash');
    setType((payment.type as Payment['type']) || 'Rent');
    setNotes(payment.notes || '');
    setConfirmRemove(startWithRemove);
    setBusy(null);
    setError('');
  }, [payment, startWithRemove]);

  const modes = method && !PAYMENT_MODES.includes(method) ? [method, ...PAYMENT_MODES] : PAYMENT_MODES;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payment?.id) return;
    setError('');
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter an amount more than 0.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Pick the payment date.');
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(billingMonth)) {
      setError('Pick the rent month.');
      return;
    }
    if (isDemo) {
      setError('Demo mode: changes are not saved.');
      return;
    }
    setBusy('save');
    try {
      const res = await apiRequest<{ payment: Payment }>(`/admin/payments/${payment.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          amount: num,
          date,
          billing_month: billingMonth,
          method,
          type,
          notes: notes.trim() || null,
        }),
      });
      invalidateTables('payments', 'tenants');
      toast('Payment updated');
      onChanged?.({ updated: res?.payment });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save the change.');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!payment?.id) return;
    if (isDemo) {
      setError('Demo mode: changes are not saved.');
      return;
    }
    setError('');
    setBusy('remove');
    try {
      await apiRequest(`/admin/payments/${payment.id}`, { method: 'DELETE' });
      invalidateTables('payments', 'tenants');
      toast('Payment removed');
      onChanged?.({ deletedId: payment.id });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not remove the payment.');
    } finally {
      setBusy(null);
    }
  };

  const who = payment
    ? `${payment.tenantName || `Tenant #${payment.tenantId}`}${payment.room_number ? ` · Room ${payment.room_number}` : ''}`
    : '';
  const originalMonth = monthLabel(payment?.billing_month || payment?.date?.slice(0, 7));

  return (
    <BottomSheet open={!!payment} onOpenChange={(open) => !open && onClose()}>
      <BottomSheetContent desktopMaxWidth="sm:max-w-[460px]">
        <BottomSheetHeader eyebrow={who} title={confirmRemove ? 'Remove payment?' : 'Edit payment'} />

        <BottomSheetBody>
          {confirmRemove ? (
            <div className="space-y-3">
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 flex gap-3">
                <AlertTriangle className="size-5 text-destructive shrink-0 mt-0.5" />
                <div className="text-sm text-foreground space-y-1">
                  <p className="font-semibold">
                    ₹{Number(payment?.amount || 0).toLocaleString('en-IN')}
                    {originalMonth ? ` for ${originalMonth} ${(payment?.type || 'Rent').toLowerCase()}` : ''}
                    {payment?.date ? `, paid ${payment.date.slice(0, 10)}` : ''}
                  </p>
                  <p className="text-muted-foreground">
                    This payment will be deleted and the month will show as unpaid again. This can't be undone.
                  </p>
                </div>
              </div>
              {error && <p className="text-xs font-medium text-destructive px-1">{error}</p>}
            </div>
          ) : (
            <form id="pg-edit-payment-form" onSubmit={save} noValidate className="space-y-3">
              <label className="block rounded-2xl bg-[var(--lavender)] p-4 cursor-text">
                <span className="block text-xs font-semibold text-[var(--lavender-foreground)]/80">AMOUNT</span>
                <div className="flex items-baseline gap-1 mt-1.5">
                  <span className="text-[36px] font-semibold leading-none text-foreground">₹</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    aria-label="Payment amount in rupees"
                    className="w-full min-w-0 bg-transparent border-0 outline-none text-[36px] font-semibold tracking-tight leading-none tabular-nums text-foreground"
                  />
                </div>
              </label>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
                <div className="min-w-0 rounded-2xl border border-border bg-card px-3.5 py-2.5">
                  <label className="block text-xs text-muted-foreground" htmlFor="pg-edit-pay-date">
                    Payment date
                  </label>
                  <div className="flex items-center gap-1 mt-1">
                    <input
                      id="pg-edit-pay-date"
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full min-w-0 bg-transparent text-sm font-semibold text-foreground outline-none tabular-nums"
                    />
                    <Calendar className="size-3.5 text-muted-foreground shrink-0 pointer-events-none hidden sm:block" />
                  </div>
                </div>
                <div className="min-w-0 rounded-2xl border border-border bg-card px-3.5 py-2.5">
                  <label className="block text-xs text-muted-foreground" htmlFor="pg-edit-pay-month">
                    For rent month
                  </label>
                  <div className="flex items-center gap-1 mt-1">
                    <input
                      id="pg-edit-pay-month"
                      type="month"
                      value={billingMonth}
                      onChange={(e) => setBillingMonth(e.target.value)}
                      className="w-full min-w-0 bg-transparent text-sm font-semibold text-foreground outline-none tabular-nums"
                    />
                    <Calendar className="size-3.5 text-muted-foreground shrink-0 pointer-events-none hidden sm:block" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
                <div className="min-w-0 rounded-2xl border border-border bg-card px-3.5 py-2.5">
                  <label className="block text-xs text-muted-foreground" htmlFor="pg-edit-pay-type">
                    Payment type
                  </label>
                  <div className="relative flex items-center mt-1">
                    <select
                      id="pg-edit-pay-type"
                      value={type}
                      onChange={(e) => setType(e.target.value as Payment['type'])}
                      className="w-full appearance-none bg-transparent pr-5 text-sm font-semibold text-foreground outline-none cursor-pointer truncate"
                    >
                      {PAYMENT_TYPES.filter(t => t !== 'Security Deposit' || payment?.type === t).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="size-3.5 text-muted-foreground pointer-events-none shrink-0" />
                  </div>
                </div>
                <div className="min-w-0 rounded-2xl border border-border bg-card px-3.5 py-2.5">
                  <label className="block text-xs text-muted-foreground" htmlFor="pg-edit-pay-mode">
                    Payment mode
                  </label>
                  <div className="relative flex items-center mt-1">
                    <select
                      id="pg-edit-pay-mode"
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                      className="w-full appearance-none bg-transparent pr-5 text-sm font-semibold text-foreground outline-none cursor-pointer truncate"
                    >
                      {modes.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="size-3.5 text-muted-foreground pointer-events-none shrink-0" />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card px-4 py-3">
                <label className="block text-xs text-muted-foreground" htmlFor="pg-edit-pay-notes">
                  Notes · Optional
                </label>
                <input
                  id="pg-edit-pay-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add a note"
                  className="w-full bg-transparent text-sm font-medium text-foreground placeholder:text-foreground/60 outline-none mt-1"
                />
              </div>

              {error && <p className="text-xs font-medium text-destructive px-1">{error}</p>}
            </form>
          )}
        </BottomSheetBody>

        <BottomSheetFooter>
          {confirmRemove ? (
            <div className="w-full flex flex-col-reverse min-[360px]:flex-row gap-2">
              <button
                type="button"
                disabled={!!busy}
                onClick={() => (startWithRemove ? onClose() : setConfirmRemove(false))}
                className="flex-1 h-12 px-5 rounded-full border border-border bg-card text-foreground font-semibold text-sm disabled:opacity-60"
              >
                Keep it
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={remove}
                className="flex-1 h-12 px-5 rounded-full bg-destructive text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busy === 'remove' ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                <span>{busy === 'remove' ? 'Removing...' : 'Remove payment'}</span>
              </button>
            </div>
          ) : (
            <div className="w-full flex flex-col gap-2">
              <button
                type="submit"
                form="pg-edit-payment-form"
                disabled={!!busy}
                className="w-full h-12 px-5 rounded-full bg-primary hover:opacity-95 active:scale-[0.99] text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60 shadow-xs"
              >
                {busy === 'save' ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                <span>{busy === 'save' ? 'Saving...' : 'Save changes'}</span>
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => {
                  setError('');
                  setConfirmRemove(true);
                }}
                className="w-full h-11 px-5 rounded-full text-destructive hover:bg-destructive/10 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Trash2 className="size-4" />
                <span>Remove this payment</span>
              </button>
            </div>
          )}
        </BottomSheetFooter>
      </BottomSheetContent>
    </BottomSheet>
  );
};

export default EditPaymentSheet;
