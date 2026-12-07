/**
 * Rent months that start on each tenant's own joining day.
 *
 * A billing month is still stored as "YYYY-MM" (payments.billing_month, room_history.billing_month).
 * For a tenant it means the rent month that STARTS in that calendar month, on their due day:
 * someone who joined on 15 Sept has "2026-09" = 15 Sept to 14 Oct, due on 15 Sept, and
 * "2026-10" = 15 Oct to 14 Nov, due on 15 Oct. A tenant who joined on the 1st works exactly as
 * before, so nothing already recorded changes meaning.
 *
 * In a short month the due day falls on the month's last day (joined on the 31st: due 30 Nov, 28 Feb).
 */

type WithJoinDate = { joinDate?: string | null } | null | undefined;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Today in India, as YYYY-MM-DD. The PG runs on Indian time, whatever the phone's clock says. */
export function todayIST(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** The tenant's joining date as YYYY-MM-DD, or '' when none is saved. */
export function joinDateOf(t: WithJoinDate): string {
  const raw = String(t?.joinDate || '').trim().slice(0, 10);
  return ISO_DAY.test(raw) ? raw : '';
}

/** Day of the month their rent is due (1 to 31). 1 when no joining date is saved. */
export function dueDayOf(t: WithJoinDate): number {
  const jd = joinDateOf(t);
  return jd ? Number(jd.slice(8, 10)) : 1;
}

function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function addMonths(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function dayInMonth(ym: string, day: number): string {
  const d = Math.min(day, daysInMonth(ym));
  return `${ym}-${String(d).padStart(2, '0')}`;
}

/** The date rent for billing month `ym` is due (YYYY-MM-DD). */
export function dueDateFor(t: WithJoinDate, ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return '';
  return dayInMonth(ym, dueDayOf(t));
}

/** The billing month after `ym`. */
export function nextMonthOf(ym: string): string {
  return addMonths(ym, 1);
}

/** The next day rent falls due for this tenant, from today on. */
export function nextDueDate(t: WithJoinDate, today: string = todayIST()): string {
  const running = currentCycleMonth(t, today);
  const due = dueDateFor(t, running);
  return due > today ? due : dueDateFor(t, addMonths(running, 1));
}

/** First and last day of billing month `ym` for this tenant. */
export function cycleRange(t: WithJoinDate, ym: string): { start: string; end: string } {
  const start = dueDateFor(t, ym);
  const nextStart = dueDateFor(t, addMonths(ym, 1));
  const end = new Date(`${nextStart}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  return { start, end: end.toISOString().slice(0, 10) };
}

/** The billing month a given day falls in for this tenant (the rent month running on that day). */
export function cycleMonthOn(t: WithJoinDate, day: string): string {
  const ym = day.slice(0, 7);
  return day >= dueDateFor(t, ym) ? ym : addMonths(ym, -1);
}

/** The billing month running today for this tenant, never before the month they joined. */
export function currentCycleMonth(t: WithJoinDate, today: string = todayIST()): string {
  const ym = cycleMonthOn(t, today);
  const jd = joinDateOf(t);
  return jd && ym < jd.slice(0, 7) ? jd.slice(0, 7) : ym;
}

/** "15th", "1st", "22nd" */
export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

/** "15 Dec" */
export function shortDate(iso: string): string {
  if (!ISO_DAY.test(iso)) return iso || '';
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** "15 Dec 2026" */
export function longDate(iso: string): string {
  if (!ISO_DAY.test(iso)) return iso || '';
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** "15 Nov – 14 Dec" */
export function cycleLabel(t: WithJoinDate, ym: string): string {
  const { start, end } = cycleRange(t, ym);
  return `${shortDate(start)} – ${shortDate(end)}`;
}

/** "Due on the 15th of every month" */
export function dueDayLabel(t: WithJoinDate): string {
  return `Rent due on the ${ordinal(dueDayOf(t))} of every month`;
}
