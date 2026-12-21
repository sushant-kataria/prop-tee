import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, invalidateTables } from '../lib/api';
import { Calendar, MessageCircle, User } from 'lucide-react';
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetBody,
  BottomSheetFooter,
} from '@/components/ui/bottom-sheet';
import { Tenant } from '../types';
import { TenantBalanceSummary, formatBillingMonthShort } from '../lib/balances';
import { toast } from '../lib/toast';

interface PendingBreakdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenant: Tenant | null;
  selectedMonth: string;
  summary: TenantBalanceSummary | null;
  onOpenProfile?: (tenant: Tenant) => void;
}

const PendingBreakdownModal: React.FC<PendingBreakdownModalProps> = ({
  isOpen,
  onClose,
  tenant,
  selectedMonth,
  summary,
  onOpenProfile,
}) => {
  const { role, isDemo } = useAuth();
  const [month, setMonth] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  if (!tenant || !summary) return null;

  const waive = async (expected: number) => {
    if (saving || !reason.trim() || !month || !tenant.id || role !== 'owner' || isDemo) return;
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/admin/tenants/${tenant.id}/waive-rent`, {
        method: 'POST', body: JSON.stringify({ month, expected, reason: reason.trim() })
      });
      invalidateTables('room_history', 'tenants');
      toast.success(`₹${expected.toLocaleString('en-IN')} waived for ${formatBillingMonthShort(month)}`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not waive rent.');
    } finally { setSaving(false); }
  };

  const handleWhatsAppReminder = () => {
    const cleanPhone = (tenant.phone || '').replace(/\D/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      toast('No valid 10-digit mobile number on record for this tenant.');
      return;
    }
    const breakdownLines = summary.allMonthItems
      .filter((m) => m.remainingDue > 0)
      .map(
        (m) =>
          `• ${m.monthLabel}: ₹${m.remainingDue.toLocaleString('en-IN')} (Paid ₹${m.paid.toLocaleString('en-IN')} / ₹${m.expected.toLocaleString('en-IN')})`
      )
      .join('\n');

    const msg =
      `Hello *${tenant.name}* (Room ${tenant.roomNumber || 'N/A'}),\n\n` +
      `Your pending PG rent balance up to *${formatBillingMonthShort(selectedMonth)}* is *₹${summary.totalPending.toLocaleString('en-IN')}*:\n` +
      `${breakdownLines}\n\n` +
      `Please settle the pending balance at your earliest convenience. Thank you!`;

    window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <BottomSheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <BottomSheetContent className="workspace-sheet" desktopMaxWidth="sm:max-w-[460px]">
        <BottomSheetHeader
          eyebrow={`ROOM ${tenant.roomNumber || 'N/A'} · ${tenant.name.toUpperCase()}`}
          title="Balance breakdown"
        />

        <BottomSheetBody>
          {/* Prominent Total Pending Hero Card */}
          <div className="rounded-3xl bg-[var(--lavender)] p-4 sm:p-5 space-y-3">
            <p className="text-xs font-semibold text-[var(--lavender-foreground)]/80">
              TOTAL PENDING
            </p>
            <p className="text-[clamp(2.25rem,11.3vw,2.875rem)] font-semibold tracking-tight leading-none tabular-nums text-foreground">
              ₹{summary.totalPending.toLocaleString('en-IN')}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
              <span>
                {formatBillingMonthShort(selectedMonth)}{' '}
                <strong className="font-semibold text-foreground tabular-nums">
                  ₹{summary.currentMonthBalance.toLocaleString('en-IN')}
                </strong>
              </span>
              <span>
                Previous months{' '}
                <strong className="font-semibold text-foreground tabular-nums">
                  ₹{summary.previousPendingTotal.toLocaleString('en-IN')}
                </strong>
              </span>
            </div>
          </div>

          {/* Monthly History List */}
          <div className="space-y-2.5">
            <h3 className="text-base font-semibold text-foreground px-0.5">
              Monthly history
            </h3>

            <div className="rounded-3xl bg-card border border-border/80 divide-y divide-border/70 overflow-hidden shadow-xs">
              {summary.allMonthItems.map((item) => {
                const hasDue = item.remainingDue > 0;
                return (
                  <div
                    key={item.month} className="px-4 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-10 rounded-xl bg-[var(--lavender-soft)] text-[var(--lavender-foreground)] flex items-center justify-center shrink-0">
                        <Calendar className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-foreground truncate">
                          {item.monthLabel}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums mt-0.5 truncate">
                          Rent ₹{item.expected.toLocaleString('en-IN')} · Paid ₹{item.paid.toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {hasDue ? (
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/12 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 tabular-nums whitespace-nowrap">
                          ₹{item.remainingDue.toLocaleString('en-IN')} due
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 whitespace-nowrap">
                          {item.waiver ? "Waived" : "Cleared"}
                        </span>
                      )}
                    </div>
                    </div>
                    {item.waiver && <p className="mt-2 break-words text-sm text-muted-foreground">
                      ₹{Number(item.waiver.waived_rent).toLocaleString('en-IN')} waived · {item.waiver.waiver_reason}
                    </p>}
                    {role === 'owner' && !isDemo && hasDue && item.recordedCharge && item.paid === 0 &&
                      item.remainingDue === item.expected && (month !== item.month ?
                      <button type="button" disabled={saving} className="mt-1 py-2 text-sm font-semibold text-primary underline"
                        onClick={() => {setMonth(item.month); setReason(''); setError('');}}>Waive rent</button>
                      : <div className="mt-3 space-y-3 rounded-xl bg-secondary p-3 text-sm">
                        <p>Remove ₹{item.expected.toLocaleString('en-IN')} for {tenant.name} ({item.monthLabel})?
                          This clears the full month without recording a payment. Other months stay unchanged.</p>
                        <label className="block">Reason for waiver
                          <textarea maxLength={240} rows={2} className="mt-1 w-full rounded-lg bg-background p-2"
                            placeholder="e.g. Moved out before rent was due" value={reason} disabled={saving}
                            onChange={e => setReason(e.target.value)}/>
                        </label>
                        {error && <p role="alert" className="text-destructive">{error}</p>}
                        <div className="flex justify-between gap-2">
                          <button type="button" disabled={saving} onClick={() => setMonth('')}>Cancel</button>
                          <button type="button" disabled={!reason.trim() || saving} onClick={() => waive(item.expected)}
                            className="rounded-xl bg-primary px-3 py-3 text-primary-foreground disabled:opacity-50">
                            {saving ? 'Saving…' : 'Confirm waiver'}
                          </button>
                        </div>
                      </div>)}
                  </div>
                );
              })}
            </div>
          </div>
        </BottomSheetBody>

        <BottomSheetFooter className="space-y-1.5">
          {!month && summary.totalPending > 0 && (
            <button
              type="button"
              onClick={handleWhatsAppReminder}
              className="w-full h-12 px-4 rounded-full bg-[#155E3F] hover:bg-[#114E34] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-xs"
            >
              <MessageCircle className="size-4 shrink-0" />
              <span className="truncate">Remind total on WhatsApp</span>
            </button>
          )}
          {onOpenProfile && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile(tenant);
              }}
              className="w-full h-10 px-4 rounded-xl text-sm font-semibold text-foreground hover:bg-accent transition-colors flex items-center justify-center gap-2"
            >
              <User className="size-4 text-muted-foreground shrink-0" />
              <span>View full profile</span>
            </button>
          )}
        </BottomSheetFooter>
      </BottomSheetContent>
    </BottomSheet>
  );
};

export default PendingBreakdownModal;
