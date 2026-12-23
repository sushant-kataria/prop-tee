import type { Payment, RoomHistoryEntry, Tenant } from '../types';
import { computeTenantBalanceSummary } from './balances';
import { dueText, rentSchedule, shortRentDate } from './rentSchedule';

const day = (value?: string | null) => String(value || '').slice(0, 10);

/** The day a tenant promised to pay. A date from an earlier month followed by a payment was a kept promise. */
export function openPromise(tenant: Tenant, payments: Payment[], today: string) {
  const promise = day(tenant.followup_date);
  const kept = promise && promise.slice(0, 7) < today.slice(0, 7) && payments.some(p =>
    String(p.tenantId) === String(tenant.id) && day(p.date) >= promise);
  return kept ? '' : promise;
}

/**
 * A current tenant's rent dates in one line: the promised day first when there is one, then the
 * usual due day. A promise never changes the due day. Empty for someone with no rent of their own.
 */
export function rentDatesText(tenant: Tenant, payments: Payment[], history: RoomHistoryEntry[], today: string) {
  const { allMonthItems, totalPending } = computeTenantBalanceSummary(tenant, today.slice(0, 7), payments, history);
  const cycle = rentSchedule(tenant, payments, today, allMonthItems);
  if (!cycle || (totalPending <= 0 && !(Number(tenant.rentAmount) > 0))) return '';
  const promise = openPromise(tenant, payments, today);
  // Once everything is paid, only a promise for a later day still means something.
  const show = promise && (totalPending > 0 || promise > today);
  return (show ? 'Promised ' + shortRentDate(promise) + ' · ' : '') + 'Rent due ' + dueText(cycle);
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
