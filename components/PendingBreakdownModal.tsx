import React from 'react';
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
import { AlertCircle, CheckCircle2, Calendar, MessageCircle, User } from 'lucide-react';
import { Tenant } from '../types';
import { TenantBalanceSummary, formatBillingMonthShort } from '../lib/balances';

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
  if (!tenant || !summary) return null;

  const handleWhatsAppReminder = () => {
    const cleanPhone = (tenant.phone || '').replace(/\D/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      alert('No valid 10-digit mobile number on record for this tenant.');
      return;
    }
    const breakdownLines = summary.allMonthItems
      .filter((m) => m.remainingDue > 0)
      .map((m) => `• ${m.monthLabel}: ₹${m.remainingDue.toLocaleString()} (Paid ₹${m.paid.toLocaleString()} / ₹${m.expected.toLocaleString()})`)
      .join('\n');

    const msg =
      `Hello *${tenant.name}* (Room ${tenant.roomNumber || 'N/A'}),\n\n` +
      `Your pending PG rent balance up to *${formatBillingMonthShort(selectedMonth)}* is *₹${summary.totalPending.toLocaleString()}*:\n` +
      `${breakdownLines}\n\n` +
      `*UPI ID:* ashirwadpg@upi\n` +
      `Please settle the pending balance at your earliest convenience. Thank you!`;

    window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg p-5 sm:p-6 max-h-[85vh] flex flex-col overflow-hidden">
        <DialogHeader className="space-y-1.5 pr-6">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <AlertCircle className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold">
                Balance Breakdown — {tenant.name}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Room #{tenant.roomNumber || 'N/A'} • Balances through {formatBillingMonthShort(selectedMonth)}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Summary Banner */}
        <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-secondary/50 border border-border text-center">
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground">Total Pending</p>
            <p className="text-sm sm:text-base font-bold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
              ₹{summary.totalPending.toLocaleString()}
            </p>
          </div>
          <div className="border-x border-border/60">
            <p className="text-[10px] uppercase font-bold text-muted-foreground">
              {formatBillingMonthShort(selectedMonth)}
            </p>
            <p className="text-sm sm:text-base font-bold font-mono text-foreground mt-0.5">
              ₹{summary.currentMonthBalance.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground">Previous Months</p>
            <p className="text-sm sm:text-base font-bold font-mono text-destructive mt-0.5">
              ₹{summary.previousPendingTotal.toLocaleString()}
            </p>
          </div>
        </div>

        <Separator />

        {/* Month-by-Month Ledger */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {summary.allMonthItems.map((item) => {
            const isTarget = item.month === selectedMonth;
            const hasDue = item.remainingDue > 0;
            return (
              <div
                key={item.month}
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                  hasDue
                    ? 'border-amber-500/30 bg-amber-500/5'
                    : 'border-border bg-card'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Calendar className="size-3.5 text-muted-foreground shrink-0" />
                    <span className="font-semibold text-xs sm:text-sm text-foreground">
                      {item.monthLabel}
                    </span>
                    {isTarget && (
                      <Badge variant="outline" className="text-[9px] h-4 px-1.5">
                        Selected Month
                      </Badge>
                    )}
                    {!isTarget && hasDue && (
                      <Badge variant="destructive" className="text-[9px] h-4 px-1.5">
                        Previous Due
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                    Rent: ₹{item.expected.toLocaleString()} • Paid: ₹{item.paid.toLocaleString()}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  {hasDue ? (
                    <span className="font-mono font-bold text-sm text-amber-600 dark:text-amber-400">
                      ₹{item.remainingDue.toLocaleString()} Due
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="size-3.5" /> Cleared
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
          {onOpenProfile ? (
            <Button
              size="sm"
              variant="outline"
              className="text-xs h-8 gap-1.5"
              onClick={() => {
                onClose();
                onOpenProfile(tenant);
              }}
            >
              <User className="size-3.5" /> View Full Profile
            </Button>
          ) : (
            <div />
          )}
          {summary.totalPending > 0 && tenant.phone && (
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 gap-1.5"
              onClick={handleWhatsAppReminder}
            >
              <MessageCircle className="size-3.5" /> Remind Total on WhatsApp
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PendingBreakdownModal;
