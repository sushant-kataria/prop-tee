import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { IndianRupee, UserPlus, MessageSquareWarning, ChevronRight, Inbox } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { Payment, Complaint, Tenant } from '../types';
import type { CloudTenant } from '../lib/cloudTenants';

type FeedItem = {
  key: string;
  kind: 'payment' | 'application' | 'complaint';
  title: string;
  detail: string;
  at: number;
  to?: string;
  tenant?: Tenant;
};

const KIND_STYLE: Record<FeedItem['kind'], { icon: React.ElementType; tint: string }> = {
  payment: { icon: IndianRupee, tint: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400' },
  application: { icon: UserPlus, tint: 'bg-sky-500/12 text-sky-600 dark:text-sky-400' },
  complaint: { icon: MessageSquareWarning, tint: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
};

const toTime = (value?: string | null) => {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
};

export const timeAgo = (ms: number, now = Date.now()) => {
  if (!ms) return '';
  const diff = Math.max(0, now - ms);
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

interface ActivityFeedProps {
  payments: Payment[];
  complaints: Complaint[];
  applications: CloudTenant[];
  tenants: Tenant[];
  onOpenTenant?: (tenant: Tenant) => void;
  limit?: number;
}

/** A Hark-style "what happened lately" list: money in, new applicants, open complaints. */
const ActivityFeed: React.FC<ActivityFeedProps> = ({ payments, complaints, applications, tenants, onOpenTenant, limit = 8 }) => {
  const items = useMemo<FeedItem[]>(() => {
    const byId = new Map(tenants.map((t) => [String(t.id), t]));
    const out: FeedItem[] = [];

    payments.forEach((p) => {
      const at = toTime(p.date);
      if (!at) return;
      out.push({
        key: `p-${p.id ?? `${p.tenantId}-${p.date}`}`,
        kind: 'payment',
        title: `${p.tenantName || byId.get(String(p.tenantId))?.name || 'Tenant'} paid ₹${Number(p.amount || 0).toLocaleString('en-IN')}`,
        detail: [p.type, p.method, p.room_number ? `Room ${p.room_number}` : ''].filter(Boolean).join(' · '),
        at,
        tenant: byId.get(String(p.tenantId)),
      });
    });

    applications
      .filter((a) => a.application_status === 'pending')
      .forEach((a) => {
        out.push({
          key: `a-${a.id}`,
          kind: 'application',
          title: `${a.name || 'Someone'} applied`,
          detail: a.roomNumber ? `Wants room ${a.roomNumber}` : 'New application to review',
          at: toTime(a.application_submitted_at || a.created_at),
          to: '/applications',
        });
      });

    complaints
      .filter((c) => c.status !== 'Resolved')
      .forEach((c) => {
        const who = c.tenantName || byId.get(String(c.tenantId))?.name;
        out.push({
          key: `c-${c.id}`,
          kind: 'complaint',
          title: c.title || 'New complaint',
          detail: [who, c.status, c.priority === 'High' ? 'High priority' : ''].filter(Boolean).join(' · '),
          at: toTime(c.created_at),
          to: '/complaints',
        });
      });

    return out.sort((a, b) => b.at - a.at).slice(0, limit);
  }, [payments, complaints, applications, tenants, limit]);

  const now = Date.now();

  return (
    <Card className="flex flex-col overflow-hidden py-0 shadow-sm border-border">
      <div className="px-4 pt-4 pb-2 flex items-center justify-between">
        <h3 className="font-semibold text-sm sm:text-base text-foreground">Recent activity</h3>
        <Link to="/payments" className="text-xs font-medium text-muted-foreground hover:text-foreground">
          All payments
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <Inbox className="size-9 text-muted-foreground/40 mb-2" />
          <p className="text-sm font-medium text-muted-foreground">Nothing new yet</p>
        </div>
      ) : (
        <ul className="px-2 pb-2">
          {items.map((item) => {
            const { icon: Icon, tint } = KIND_STYLE[item.kind];
            const body = (
              <>
                <span className={cn('size-9 rounded-full flex items-center justify-center shrink-0', tint)}>
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground truncate">{item.title}</span>
                  {item.detail && (
                    <span className="block text-xs text-muted-foreground truncate">{item.detail}</span>
                  )}
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">{timeAgo(item.at, now)}</span>
                <ChevronRight className="size-4 text-muted-foreground/60 shrink-0" />
              </>
            );
            const rowClass =
              'w-full flex items-center gap-3 px-2 py-2.5 rounded-xl text-left hover:bg-accent/60 active:bg-accent transition-colors';
            return (
              <li key={item.key}>
                {item.to ? (
                  <Link to={item.to} className={rowClass}>{body}</Link>
                ) : (
                  <button
                    type="button"
                    className={rowClass}
                    onClick={() => item.tenant && onOpenTenant?.(item.tenant)}
                    disabled={!item.tenant}
                  >
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

export default ActivityFeed;
