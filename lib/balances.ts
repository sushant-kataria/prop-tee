import { Payment, RoomHistoryEntry, Tenant } from '../types';
import { dueDateFor, todayIST } from './billing';

export interface MonthlyBalanceItem {
  month: string;
  monthLabel: string;
  expected: number;
  paid: number;
  rawBalance: number;
  remainingDue: number;
  /** The day this month's rent falls due for this tenant (their joining day). */
  dueDate: string;
  /** True while the due day is still ahead: whatever is unpaid is not owed yet. */
  notDueYet: boolean;
  /** What is still unpaid for a month that is not due yet. */
  upcoming: number;
}

export interface TenantBalanceSummary {
  currentMonthExpected: number;
  currentMonthPaid: number;
  currentMonthBalance: number;
  previousPendingTotal: number;
  totalPending: number;
  previousDueItems: MonthlyBalanceItem[];
  allMonthItems: MonthlyBalanceItem[];
  /** Due date of the target month's rent for this tenant. */
  currentDueDate: string;
  /** Target month's rent is not due yet (their due day is still ahead). */
  currentNotDueYet: boolean;
  /** What will fall due on currentDueDate if nothing more is paid. */
  currentUpcoming: number;
}

export function getPaymentBillingMonth(p: Payment): string {
  return p.billing_month || (p.date ? p.date.substring(0, 7) : '');
}

export function formatBillingMonthShort(ym: string): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

export function computeTenantBalanceSummary(
  tenant: Tenant,
  targetMonth: string,
  payments: Payment[],
  roomHistory: RoomHistoryEntry[],
  today: string = todayIST()
): TenantBalanceSummary {
  const tid = String(tenant.id);
  const tenantPayments = payments.filter(
    (p) => String(p.tenantId) === tid && (p.type || 'Rent') === 'Rent'
  );
  const tenantHistory = roomHistory.filter(
    (h) =>
      h.tenant_id !== null &&
      h.tenant_id !== undefined &&
      String(h.tenant_id) === tid &&
      (h.event_type === 'Stay' || h.event_type === 'Moved Out' || h.event_type === 'Transferred')
  );

  // Build ordered list of billing months <= targetMonth relevant to this tenant
  const monthSet = new Set<string>();
  tenantHistory.forEach((h) => {
    if (h.billing_month && h.billing_month <= targetMonth) {
      monthSet.add(h.billing_month);
    }
  });
  tenantPayments.forEach((p) => {
    const bm = getPaymentBillingMonth(p);
    if (bm && bm <= targetMonth) {
      monthSet.add(bm);
    }
  });
  if (tenant.status !== 'Left' && targetMonth) {
    monthSet.add(targetMonth);
  }

  const orderedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b));
  const snapshotMonths = new Set(
    roomHistory.map((h) => h.billing_month).filter((m): m is string => Boolean(m))
  );

  const items: MonthlyBalanceItem[] = orderedMonths.map((ym) => {
    const histForMonth = tenantHistory.filter((h) => h.billing_month === ym);
    const hasHist = histForMonth.length > 0;
    const histExpected = histForMonth.reduce(
      (maxVal, h) => Math.max(maxVal, Number(h.monthly_rent ?? 0)),
      0
    );
    const snapshotExistsForMonth = snapshotMonths.has(ym);

    const expected = hasHist
      ? histExpected
      : ym === targetMonth && tenant.status !== 'Left' && !snapshotExistsForMonth
      ? Number(tenant.rentAmount || 0)
      : 0;

    const paid = tenantPayments
      .filter((p) => getPaymentBillingMonth(p) === ym)
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);

    const rawBalance = expected - paid;
    const dueDate = dueDateFor(tenant, ym);
    return {
      month: ym,
      monthLabel: formatBillingMonthShort(ym),
      expected,
      paid,
      rawBalance,
      remainingDue: Math.max(0, rawBalance),
      dueDate,
      notDueYet: Boolean(dueDate) && dueDate > today,
      upcoming: 0,
    };
  });

  // Allocate any later surplus payments FIFO against oldest prior unpaid balances
  let creditPool = 0;
  items.forEach((item) => {
    if (item.expected > 0 && item.rawBalance < 0) {
      creditPool += Math.abs(item.rawBalance);
      item.remainingDue = 0;
    }
  });

  for (const item of items) {
    if (item.remainingDue > 0 && creditPool > 0) {
      const applied = Math.min(item.remainingDue, creditPool);
      item.remainingDue -= applied;
      creditPool -= applied;
    }
  }

  // A month whose due day (the tenant's joining day) is still ahead is not owed yet. What is left
  // unpaid for it shows as upcoming, not as a due.
  for (const item of items) {
    if (item.notDueYet) {
      item.upcoming = item.remainingDue;
      item.remainingDue = 0;
    }
  }

  const currentItem = items.find((i) => i.month === targetMonth);
  const currentMonthExpected =
    currentItem?.expected ?? (tenant.status !== 'Left' ? Number(tenant.rentAmount || 0) : 0);
  const currentMonthPaid = currentItem?.paid ?? 0;
  const currentMonthBalance = currentItem?.remainingDue ?? 0;

  const previousDueItems = items.filter((i) => i.month < targetMonth && i.remainingDue > 0);
  const previousPendingTotal = previousDueItems.reduce((s, i) => s + i.remainingDue, 0);

  return {
    currentMonthExpected,
    currentMonthPaid,
    currentMonthBalance,
    previousPendingTotal,
    totalPending: currentMonthBalance + previousPendingTotal,
    previousDueItems,
    allMonthItems: [...items].reverse(),
    currentDueDate: currentItem?.dueDate ?? dueDateFor(tenant, targetMonth),
    currentNotDueYet: currentItem ? currentItem.notDueYet : dueDateFor(tenant, targetMonth) > today,
    currentUpcoming: currentItem?.upcoming ?? 0,
  };
}
