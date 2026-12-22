import type { Payment, RoomHistoryEntry, Tenant } from '../types';
import { computeTenantBalanceSummary } from './balances';
import { rentSchedule } from './rentSchedule';

const day = (value?: string | null) => String(value || '').slice(0, 10);

/** The day a tenant promised to pay. A date from an earlier month followed by a payment was a kept promise. */
export function openPromise(tenant: Tenant, payments: Payment[], today: string) {
  const promise = day(tenant.followup_date);
  const kept = promise && promise.slice(0, 7) < today.slice(0, 7) && payments.some(p =>
    String(p.tenantId) === String(tenant.id) && day(p.date) >= promise);
  return kept ? '' : promise;
}

/**
 * Everyone who still owes rent, split by whether to ask today. "Today" means rent past its due
 * day, rent due today, or a promised date that has arrived. Everyone else is "coming".
 */
export function collectList(tenants: Tenant[], payments: Payment[], history: RoomHistoryEntry[], today: string) {
  const month = today.slice(0, 7);
  const rows = tenants.flatMap(tenant => {
    const summary = computeTenantBalanceSummary(tenant, month, payments, history);
    const cycle = rentSchedule(tenant, payments, today, summary.allMonthItems);
    if (!cycle || summary.totalPending <= 0) return [];
    const promise = openPromise(tenant, payments, today);

    const promised = !!promise && promise <= today;
    const waiting = !!promise && promise > today;
    const dueToday = cycle.due === today;
    const askNow = !waiting && (promised || cycle.overdueAmount > 0 || dueToday);
    // A promise covers the whole balance; otherwise ask only for the months past their due day.
    const partOnly = askNow && !promised && !dueToday && cycle.overdueAmount < summary.totalPending;
    return [{
      tenant, summary, cycle, promise, promised, askNow,
      owed: summary.totalPending,
      amount: partOnly ? cycle.overdueAmount : summary.totalPending,
      months: partOnly ? cycle.overdueMonths
        : summary.allMonthItems.filter(i => i.remainingDue > 0).map(i => i.month).sort(),
    }];
  });
  const when = (r: typeof rows[number]) => r.promise || r.cycle.due;
  return {
    today: rows.filter(r => r.askNow).sort((a, b) => b.amount - a.amount || a.cycle.due.localeCompare(b.cycle.due)),
    coming: rows.filter(r => !r.askNow).sort((a, b) => when(a).localeCompare(when(b))),
  };
}
export type CollectRow = ReturnType<typeof collectList>['today'][number];
