import React, { useMemo, useState } from 'react';
import { CalendarClock, Phone, X } from 'lucide-react';
import { WhatsAppIcon } from './ui/whatsapp-icon';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Payment, RoomHistoryEntry, Tenant } from '../types';
import { computeTenantBalanceSummary } from '../lib/balances';
import { apiRequest, invalidateTables } from '../lib/api';
import { toast, confirmDialog } from '../lib/toast';
import { dueMonthsText, rentReminderLink, rentReminderText } from '../lib/rentReminder';

interface Props {
  tenants: Tenant[];
  payments: Payment[];
  roomHistory: RoomHistoryEntry[];
  onOpenTenant: (tenant: Tenant) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function localToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function whenText(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1) return `In ${days} days`;
  if (days === -1) return '1 day late';
  return `${-days} days late`;
}

/**
 * Tenants who said they'll pay by a date (the "pay by" date on their profile) and still owe rent.
 * A promise drops off the list by itself once the tenant's dues are cleared, or once a new
 * month starts after they paid.
 */
const PromisedPaymentsCard: React.FC<Props> = ({ tenants, payments, roomHistory, onOpenTenant }) => {
  const [clearingId, setClearingId] = useState<Tenant["id"] | null>(null);

  const promises = useMemo(() => {
    const today = localToday();
    const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    return tenants
      .filter((t) => t.status !== 'Left' && t.followup_date)
      .map((t) => {
        const summary = computeTenantBalanceSummary(t, month, payments, roomHistory);
        const [y, m, d] = String(t.followup_date).slice(0, 10).split('-').map(Number);
        const date = new Date(y, (m || 1) - 1, d || 1);
        const days = Math.round((date.getTime() - today.getTime()) / DAY_MS);
        return { tenant: t, due: summary.totalPending, months: dueMonthsText(summary, month), date, days };
      })
      // A date from an earlier month that was followed by a payment was a kept promise; the
      // rent owed now is new, so it shouldn't show as late.
      .filter((p) => {
        if (p.due <= 0) return false;
        const promised = String(p.tenant.followup_date).slice(0, 10);
        if (promised.slice(0, 7) >= month) return true;
        return !payments.some(
          (pay) => String(pay.tenantId) === String(p.tenant.id) && String(pay.date || '').slice(0, 10) >= promised
        );
      })
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }, [tenants, payments, roomHistory]);

  const lateCount = promises.filter((p) => p.days < 0).length;
  const total = promises.reduce((sum, p) => sum + p.due, 0);

  const clearPromise = async (tenant: Tenant) => {
    if (!(await confirmDialog(`Remove ${tenant.name}'s pay-by date?`, { confirmLabel: 'Remove', danger: true }))) return;
    setClearingId(tenant.id);
    try {
      await apiRequest(`/admin/tenants/${tenant.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ followup_date: null, followup_label: null }),
      });
      invalidateTables('tenants');
    } catch (err: any) {
      toast(err?.message || 'Could not remove the date.');
    } finally {
      setClearingId(null);
    }
  };

  return (
    <Card className="flex flex-col overflow-hidden py-0 shadow-sm border-border">
      <div className="p-4 border-b border-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock className="size-4 text-primary shrink-0" />
          <h3 className="font-semibold text-sm sm:text-base text-foreground truncate">Promised payments</h3>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {lateCount > 0 && (
            <Badge variant="destructive" className="text-xs">
              {lateCount} late
            </Badge>
          )}
          {promises.length > 0 && (
            <span className="text-xs text-muted-foreground font-mono">₹{total.toLocaleString('en-IN')}</span>
          )}
        </div>
      </div>

      <div className="p-3 sm:p-4 space-y-2">
        {promises.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4 text-center">
            No open promises. Add a "pay by" date from a tenant's profile when they promise to pay later.
          </p>
        ) : (
          promises.map(({ tenant, due, months, date, days }) => {
            const late = days < 0;
            const soon = days >= 0 && days <= 1;
            const waLink = rentReminderLink(
              tenant.phone,
              rentReminderText({
                name: tenant.name,
                room: String(tenant.roomNumber || ''),
                amount: due,
                months,
                promisedDate: String(tenant.followup_date || ''),
              })
            );
            return (
              <div
                key={tenant.id}
                className={`flex items-center gap-3 py-2.5 pl-3 pr-1.5 rounded-xl border cursor-pointer transition-colors hover:bg-accent/60 ${
                  late ? 'border-destructive/40 bg-destructive/5' : 'border-border/40'
                }`}
                onClick={() => onOpenTenant(tenant)}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground truncate">{tenant.name}</p>
                    <p
                      className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                        late ? 'text-destructive' : soon ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'
                      }`}
                    >
                      {whenText(days)}
                    </p>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-0.5">
                    <p className="text-xs text-muted-foreground truncate">
                      Room {tenant.roomNumber || 'N/A'} ·{' '}
                      <span className="font-mono text-foreground">₹{due.toLocaleString('en-IN')}</span>
                    </p>
                    <p className="text-xs text-muted-foreground whitespace-nowrap shrink-0">
                      {date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {waLink && (
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="size-9 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-sm hover:brightness-95 active:scale-95 transition"
                      aria-label={`Send ${tenant.name} a WhatsApp reminder`}
                      title="Send WhatsApp reminder"
                    >
                      <WhatsAppIcon className="size-[18px]" />
                    </a>
                  )}
                  {tenant.phone && (
                    <a
                      href={`tel:${String(tenant.phone).replace(/\D/g, '').slice(-10)}`}
                      onClick={(e) => e.stopPropagation()}
                      className="size-9 rounded-full border border-border flex items-center justify-center hover:bg-accent active:scale-95 transition"
                      aria-label={`Call ${tenant.name}`}
                      title="Call"
                    >
                      <Phone className="size-4" />
                    </a>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 rounded-full text-muted-foreground"
                    disabled={clearingId === tenant.id}
                    aria-label={`Remove ${tenant.name}'s pay-by date`}
                    onClick={(e) => {
                      e.stopPropagation();
                      clearPromise(tenant);
                    }}
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
};

export default PromisedPaymentsCard;
