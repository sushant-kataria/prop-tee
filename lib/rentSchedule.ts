import type { Payment, Tenant } from '../types';
import type { MonthlyBalanceItem } from './balances';

// Fixed first-of-month agreements follow the tenant, even after a room change.
const firstOfMonth = new Set(['83', '84']);

export function indiaToday(now = Date.now()) {
  return new Date(now + 330 * 60000).toISOString().slice(0, 10);
}

function day(value?: string) {
  const iso = value?.slice(0, 10);
  return iso && /^\d{4}-\d\d-\d\d$/.test(iso) && Number.isFinite(Date.parse(iso))
    && new Date(iso).toISOString().startsWith(iso) ? iso : '';
}

function nextMonth(start: string) {
  const [year, month, date] = start.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date, last))).toISOString().slice(0, 10);
}

/** The day a month's rent was fully paid. Part payments before that day don't count. */
function clearedOn(month: MonthlyBalanceItem, rents: Payment[]) {
  let sum = 0;
  const own = rents.filter(p => (p.billing_month || p.date?.slice(0, 7)) === month.month)
    .sort((a, b) => day(a.date).localeCompare(day(b.date)));
  for (const p of own) {
    sum += Number(p.amount);
    if (sum >= month.expected) return day(p.date);
  }
  // Cleared with money left over from another month.
  return day((own.length ? own : rents).map(p => p.date).sort().at(-1));
}

/**
 * The one rent rule. Each month's rent falls due one month after the previous month's rent was
 * cleared in full, never before that month starts, and it is overdue while any of it is unpaid
 * past that day. A part payment lowers what is owed and leaves the due date alone.
 *
 * `months` is `allMonthItems` from the dues ledger. A resident's own login has no ledger, so
 * without it the date falls back to the last receipt plus one month.
 */
export function rentSchedule(tenant: Tenant, payments: Payment[], today: string, months?: MonthlyBalanceItem[]) {
  if (tenant.status === 'Left' || ['pending','rejected'].includes(tenant.application_status ?? '')) return null;
  const id = String(tenant.id);
  const fixed = firstOfMonth.has(id);
  const rents = payments.filter(p => String(p.tenantId) === id && p.type === 'Rent' && Number(p.amount) > 0
    && day(p.date) && day(p.date) <= today);
  const paid = rents.length > 0;
  let joined = day(tenant.joinDate) || day(tenant.moveInDate);
  if (joined && fixed && !joined.endsWith('-01')) joined = nextMonth(joined.slice(0, 7) + '-01');

  let start = '', due = '', overdueAmount = 0;
  // With several months unpaid: the newest one and its own due day. `due` stays the oldest.
  let latest: { month: string; due: string } | null = null;
  const overdueMonths: string[] = [];
  if (months?.length) {
    const ordered = [...months].sort((a, b) => a.month.localeCompare(b.month));
    let cycle = '', next = joined;
    // A short first stay can end before the calendar month does. Its explicit
    // handoff date starts the next billed month, even for an advance receipt.
    let handoff = '', shifted = false;
    const dueFor = (month: string) => {
      if (!fixed && shifted && next) return next;
      const first = month + '-01';
      return fixed || !next || next < first ? first : next;
    };
    for (const item of ordered) {
      const itemDue = dueFor(item.month);
      if (item.remainingDue > 0) {
        if (!due) { due = itemDue; start = cycle || itemDue; }
        else latest = { month: item.month, due: itemDue };
        if (itemDue < today) { overdueAmount += item.remainingDue; overdueMonths.push(item.month); }
        cycle = itemDue;
      } else cycle = handoff || (!fixed && item.paid > 0 && clearedOn(item, rents)) || itemDue;
      handoff = fixed ? '' : day(item.nextCycleStart);
      if (handoff) shifted = true;
      next = handoff || nextMonth(cycle);
    }
    if (!due) {
      // Nothing owed: the next bill is for the first month that isn't already paid ahead.
      let month = nextMonth(ordered[ordered.length - 1].month + '-01').slice(0, 7);
      for (;;) {
        const ahead = rents.filter(p => p.billing_month === month);
        const rent = Number(tenant.rentAmount);
        if (!(rent > 0) || ahead.reduce((sum, p) => sum + Number(p.amount), 0) < rent) break;
        cycle = handoff || (fixed ? month + '-01' : ahead.map(p => day(p.date)).sort().at(-1)!);
        handoff = '';
        next = nextMonth(cycle);
        month = nextMonth(month + '-01').slice(0, 7);
      }
      start = cycle;
      due = dueFor(month);
    }
  } else {
    for (const p of rents) {
      const received = day(p.date);
      const cycle = fixed ? day(p.billing_month + '-01') || received.slice(0, 7) + '-01' : received;
      if (cycle > start) start = cycle;
    }
    if (!start) start = joined;
    if (!start) return null;
    due = paid ? nextMonth(start) : start;
  }
  const days = (Date.parse(due) - Date.parse(today)) / 86400000;
  const period = Math.abs(days) + (Math.abs(days) === 1 ? ' day' : ' days');
  const label = days < 0 ? period + ' overdue' : days === 0 ? 'Due today' : 'Due in ' + period;
  const group = days < 0 ? 'Overdue' : days === 0 ? 'Due today' : days <= 7 ? 'Next 7 days' : 'Later';
  return { start, due, label, group, paid, fixed, overdueAmount, overdueMonths, latest };
}

const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
export const rentDate = (iso: string) => formatter.format(new Date(iso));
export const shortRentDate = (iso: string) => rentDate(iso).replace(/ \d{4}$/, '');

/** The rent due day in a few words, e.g. "8 Dec", or "1 Sep, then 3 Jan" when an older month is unpaid too. */
export const dueText = (cycle: NonNullable<ReturnType<typeof rentSchedule>>) =>
  shortRentDate(cycle.due) + (cycle.latest && cycle.latest.due !== cycle.due ? ', then ' + shortRentDate(cycle.latest.due) : '');
