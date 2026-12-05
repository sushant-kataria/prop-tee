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
import { IndianRupee, Loader2, Calendar } from 'lucide-react';
import { Tenant } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';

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

  const availableTenants = preselectedTenant
    ? [preselectedTenant]
    : tenantsList.filter((t) => t.status !== 'Left');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setDate(new Date().toISOString().slice(0, 10));
    setBillingMonth(defaultMonth || new Date().toISOString().slice(0, 7));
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
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
            <IndianRupee className="size-4 text-emerald-600" />
            Record Payment
          </DialogTitle>
          <DialogDescription className="text-xs">
            Record a payment with the exact date received and which month&apos;s rent it pays for.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {preselectedTenant ? (
            <div className="p-3 rounded-lg bg-secondary/40 border border-border text-xs">
              <p className="font-bold text-foreground">{preselectedTenant.name}</p>
              <p className="text-muted-foreground font-mono mt-0.5">
                Room #{preselectedTenant.roomNumber || 'N/A'} • Monthly Rent: ₹
                {Number(preselectedTenant.rentAmount || 0).toLocaleString()}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label>Tenant *</Label>
              <select
                required
                value={selectedTenantId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedTenantId(id);
                  const found = tenantsList.find((t) => String(t.id) === id);
                  if (found?.rentAmount) setAmount(String(found.rentAmount));
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Select tenant...</option>
                {availableTenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    Room {t.roomNumber || 'N/A'} — {t.name} (₹{Number(t.rentAmount || 0).toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Amount Received (₹) *</Label>
              <Input
                type="number"
                required
                min={1}
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="4500"
                className="font-mono font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Payment Type</Label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as any)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="Rent">Rent</option>
                <option value="Security Deposit">Security Deposit</option>
                <option value="Bill">Bill</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1">
                <Calendar className="size-3.5 text-muted-foreground" />
                For Rent Month *
              </Label>
              <Input
                type="month"
                required
                value={billingMonth}
                onChange={(e) => setBillingMonth(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Date Received *</Label>
              <Input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Payment Mode *</Label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label>Notes (Optional)</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Cleared October balance, part payment..."
            />
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              Save Payment
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default RecordPaymentModal;
