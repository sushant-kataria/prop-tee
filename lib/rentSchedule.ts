import type { Payment, Tenant } from '../types';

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

export function rentSchedule(tenant: Tenant, payments: Payment[], today: string) {
  if (tenant.status === 'Left' || ['pending','rejected'].includes(tenant.application_status ?? '')) return null;
  const id = String(tenant.id);
  const fixed = firstOfMonth.has(id);
  let start = '';
  for (const p of payments) {
    if (String(p.tenantId) !== id || p.type !== 'Rent' || !(Number(p.amount) > 0)) continue;
    const received = day(p.date);
    if (!received || received > today) continue;
    const cycle = fixed ? day(p.billing_month + '-01') || received.slice(0, 7) + '-01' : received;
    if (cycle > start) start = cycle;
  }
  const paid = !!start;
  if (!paid) {
    start = day(tenant.joinDate) || day(tenant.moveInDate);
    if (!start) return null;
    if (fixed && !start.endsWith('-01')) start = nextMonth(start.slice(0, 7) + '-01');
  }
  const due = paid ? nextMonth(start) : start;
  const days = (Date.parse(due) - Date.parse(today)) / 86400000;
  const period = Math.abs(days) + (Math.abs(days) === 1 ? ' day' : ' days');
  const label = days < 0 ? period + ' overdue' : days === 0 ? 'Due today' : 'Due in ' + period;
  const group = days < 0 ? 'Overdue' : days === 0 ? 'Due today' : days <= 7 ? 'Next 7 days' : 'Later';
  return { start, due, label, group, paid, fixed };
}

const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
export const rentDate = (iso: string) => formatter.format(new Date(iso));
