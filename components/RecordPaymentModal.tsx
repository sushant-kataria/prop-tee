import React, { useEffect, useState } from 'react';
import { Calendar, Check, ChevronDown, Loader2 } from 'lucide-react';
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetBody,
  BottomSheetFooter,
} from '@/components/ui/bottom-sheet';
import { Tenant } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';
import { currentCycleMonth, cycleLabel } from '../lib/billing';
import { useAuth } from '../context/AuthContext';

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedTenant?: Tenant | null;
  tenantsList?: Tenant[];
  defaultMonth?: string;
  onSaved?: () => void;
}

const PAYMENT_MODES = [
  'UPI (YES BANK)',
  'UPI (SBI)',
  'Cash',
  'UPI',
  'Bank Transfer',
  'Card',
];

const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  isOpen,
  onClose,
  preselectedTenant,
  tenantsList = [],
  defaultMonth,
  onSaved,
}) => {
  const { isDemo } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const currentYm = today.slice(0, 7);

  const [selectedTenantId, setSelectedTenantId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [date, setDate] = useState<string>(today);
  const [billingMonth, setBillingMonth] = useState<string>(defaultMonth || currentYm);
  const [method, setMethod] = useState<string>('UPI (YES BANK)');
  const [type, setType] = useState<'Rent' | 'Security Deposit' | 'Bill' | 'Other'>('Rent');
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedTenantForMonth =
    (preselectedTenant && String(preselectedTenant.id) === selectedTenantId ? preselectedTenant : null) ||
    tenantsList.find((t) => String(t.id) === selectedTenantId) ||
    null;

  const availableTenants = preselectedTenant
    ? [preselectedTenant]
    : tenantsList.filter((t) => t.status !== 'Left');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    const nowDate = new Date().toISOString().slice(0, 10);
    setDate(nowDate);
    const startTenant =
      preselectedTenant || tenantsList.find((t) => t.status !== 'Left') || tenantsList[0] || null;
    // With no month given, start on the tenant's own rent month running today (from their joining day).
    setBillingMonth(defaultMonth || (startTenant ? currentCycleMonth(startTenant) : nowDate.slice(0, 7)));
    setNotes('');
    setType('Rent');
    setMethod('UPI (YES BANK)');

    if (preselectedTenant) {
      setSelectedTenantId(String(preselectedTenant.id || ''));
      setAmount(preselectedTenant.rentAmount ? String(preselectedTenant.rentAmount) : '');
    } else if (tenantsList.length > 0) {
      const first = tenantsList.find((t) => t.status !== 'Left') || tenantsList[0];
      setSelectedTenantId(String(first?.id || ''));
      setAmount(first?.rentAmount ? String(first.rentAmount) : '');
    } else {
      setSelectedTenantId('');
      setAmount('');
    }
  }, [isOpen, preselectedTenant, defaultMonth]);

  const selectedTenant =
    preselectedTenant ||
    tenantsList.find((t) => String(t.id) === String(selectedTenantId)) ||
    null;

  const ensureVisibleOnFocus = (e: React.FocusEvent<HTMLElement>) => {
    const el = e.currentTarget;
    setTimeout(() => {
      el.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }, 120);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const numAmount = Number(amount);
    if (!selectedTenant?.id) {
      setError('Select a tenant.');
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError('Enter a valid payment amount.');
      return;
    }
    if (isDemo) {
      setError('Demo mode: payment validated locally (not saved to live database).');
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/admin/payments', {
        method: 'POST',
        body: JSON.stringify({
          tenantId: Number(selectedTenant.id),
          amount: numAmount,
          date,
          billing_month: billingMonth,
          room_number: selectedTenant.roomNumber || null,
          method,
          type,
          notes: notes.trim() || undefined,
        }),
      });
      invalidateTables('payments', 'tenants', 'rooms', 'room_history');
      if (onSaved) onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <BottomSheetContent desktopMaxWidth="sm:max-w-[460px]">
        <BottomSheetHeader title="Record payment" />

        <BottomSheetBody>
          <form id="pg-record-payment-form" onSubmit={handleSubmit} className="space-y-3">
            {/* Large Editable Amount Hero Box */}
            <label className="block rounded-2xl bg-[var(--lavender)] p-4 cursor-text">
              <span className="block text-xs font-semibold text-[var(--lavender-foreground)]/80">
                AMOUNT
              </span>
              <div className="flex items-baseline gap-1 mt-1.5">
                <span className="text-[36px] sm:text-[42px] font-semibold leading-none text-foreground">
                  ₹
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  step="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  onFocus={ensureVisibleOnFocus}
                  placeholder="4500"
                  aria-label="Payment amount in rupees"
                  className="w-full min-w-0 bg-transparent border-0 outline-none text-[36px] sm:text-[42px] font-semibold tracking-tight leading-none tabular-nums text-foreground placeholder:text-muted-foreground/40"
                />
              </div>
            </label>

            {/* Tenant Card */}
            <div className="rounded-2xl border border-border bg-card px-4 py-3">
              <span className="block text-xs text-muted-foreground">Tenant</span>
              {preselectedTenant ? (
                <p className="text-sm font-semibold text-foreground mt-0.5 truncate">
                  {preselectedTenant.name} · Room {preselectedTenant.roomNumber || 'N/A'}
                </p>
              ) : (
                <div className="relative mt-0.5 flex items-center">
                  <select
                    required
                    aria-label="Select tenant"
                    value={selectedTenantId}
                    onFocus={ensureVisibleOnFocus}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedTenantId(id);
                      const found = tenantsList.find((t) => String(t.id) === id);
                      if (found?.rentAmount) setAmount(String(found.rentAmount));
                      if (found && !defaultMonth) setBillingMonth(currentCycleMonth(found));
                    }}
                    className="w-full appearance-none bg-transparent pr-6 text-sm font-semibold text-foreground outline-none cursor-pointer truncate"
                  >
                    <option value="">Select tenant...</option>
                    {availableTenants.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} · Room {t.roomNumber || 'N/A'} (₹
                        {Number(t.rentAmount || 0).toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="size-4 text-muted-foreground pointer-events-none shrink-0" />
                </div>
              )}
            </div>

            {/* Payment Date & Rent Month */}
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
              <div className="min-w-0 rounded-2xl border border-border bg-card px-3.5 py-2.5">
                <label className="block text-xs text-muted-foreground" htmlFor="pg-pay-date">
                  Payment date
                </label>
                <div className="flex items-center justify-between gap-1 mt-1">
                  <input
                    id="pg-pay-date"
                    type="date"
                    required
                    value={date}
                    onFocus={ensureVisibleOnFocus}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-w-0 bg-transparent text-xs sm:text-sm font-semibold text-foreground outline-none tabular-nums"
                  />
                  <Calendar className="size-3.5 text-muted-foreground shrink-0 pointer-events-none hidden sm:block" />
                </div>
              </div>

              <div className="min-w-0 rounded-2xl border border-border bg-card px-3.5 py-2.5">
                <label className="block text-xs text-muted-foreground" htmlFor="pg-pay-month">
                  For rent month
                </label>
                <div className="flex items-center justify-between gap-1 mt-1">
                  <input
                    id="pg-pay-month"
                    type="month"
                    required
                    value={billingMonth}
                    onFocus={ensureVisibleOnFocus}
                    onChange={(e) => setBillingMonth(e.target.value)}
                    className="w-full min-w-0 bg-transparent text-xs sm:text-sm font-semibold text-foreground outline-none tabular-nums"
                  />
                  <Calendar className="size-3.5 text-muted-foreground shrink-0 pointer-events-none hidden sm:block" />
                </div>
                {selectedTenantForMonth && /^\d{4}-\d{2}$/.test(billingMonth) && (
                  <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                    {cycleLabel(selectedTenantForMonth, billingMonth)}
                  </p>
                )}
              </div>
            </div>

            {/* Payment Type & Payment Mode */}
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
              <div className="min-w-0 rounded-2xl border border-border bg-card px-3.5 py-2.5">
                <label className="block text-xs text-muted-foreground" htmlFor="pg-pay-type">
                  Payment type
                </label>
                <div className="relative flex items-center mt-1">
                  <select
                    id="pg-pay-type"
                    value={type}
                    onFocus={ensureVisibleOnFocus}
                    onChange={(e) => setType(e.target.value as any)}
                    className="w-full appearance-none bg-transparent pr-5 text-xs sm:text-sm font-semibold text-foreground outline-none cursor-pointer truncate"
                  >
                    <option value="Rent">Rent</option>
                    <option value="Security Deposit">Security Deposit</option>
                    <option value="Bill">Bill</option>
                    <option value="Other">Other</option>
                  </select>
                  <ChevronDown className="size-3.5 text-muted-foreground pointer-events-none shrink-0" />
                </div>
              </div>

              <div className="min-w-0 rounded-2xl border border-border bg-card px-3.5 py-2.5">
                <label className="block text-xs text-muted-foreground" htmlFor="pg-pay-mode">
                  Payment mode
                </label>
                <div className="relative flex items-center mt-1">
                  <select
                    id="pg-pay-mode"
                    value={method}
                    onFocus={ensureVisibleOnFocus}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full appearance-none bg-transparent pr-5 text-xs sm:text-sm font-semibold text-foreground outline-none cursor-pointer truncate"
                  >
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="size-3.5 text-muted-foreground pointer-events-none shrink-0" />
                </div>
              </div>
            </div>

            {/* Notes Optional */}
            <div className="rounded-2xl border border-border bg-card px-4 py-3">
              <label className="block text-xs text-muted-foreground" htmlFor="pg-pay-notes">
                Notes · Optional
              </label>
              <input
                id="pg-pay-notes"
                type="text"
                value={notes}
                onFocus={ensureVisibleOnFocus}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add a note"
                className="w-full bg-transparent text-sm font-medium text-foreground placeholder:text-foreground/60 outline-none mt-1"
              />
            </div>

            {error && (
              <p className="text-xs font-medium text-destructive px-1">{error}</p>
            )}
          </form>
        </BottomSheetBody>

        <BottomSheetFooter>
          <button
            type="submit"
            form="pg-record-payment-form"
            disabled={saving}
            className="w-full h-12 px-5 rounded-full bg-primary hover:opacity-95 active:scale-[0.99] text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60 shadow-xs"
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Check className="size-4" />
            )}
            <span>{saving ? 'Saving...' : 'Save payment'}</span>
          </button>
        </BottomSheetFooter>
      </BottomSheetContent>
    </BottomSheet>
  );
};

export default RecordPaymentModal;
