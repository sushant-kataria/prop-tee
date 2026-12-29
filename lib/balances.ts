import type { Payment, RoomHistoryEntry, Tenant } from '../types';

export interface MonthlyBalanceItem {
  month: string;
  monthLabel: string;
  expected: number;
  paid: number;
  rawBalance: number;
  remainingDue: number;
  waiver?: RoomHistoryEntry;
  customReason?: string;
  nextCycleStart?: string;
  recordedCharge?: boolean;
}

export interface TenantBalanceSummary {
  currentMonthExpected: number;
  currentMonthPaid: number;
  currentMonthBalance: number;
  previousPendingTotal: number;
  totalPending: number;
  previousDueItems: MonthlyBalanceItem[];
  allMonthItems: MonthlyBalanceItem[];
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

// A single future booking is not a complete occupancy register.
// Keep past snapshots authoritative and never infer a stay before joining.
export function canCarryStay(tenant: Tenant, month: string, currentMonth: string, hasSnapshot: boolean) {
  if (tenant.status === 'Left' || ['pending', 'rejected'].includes(tenant.application_status ?? '')) return false;
  const joined = (tenant.joinDate || tenant.moveInDate)?.slice(0, 7);
  if (joined && month < joined) return false;
  if (tenant.left_date && month > tenant.left_date.slice(0, 7)) return false;
  return !hasSnapshot || (month >= currentMonth && (!!joined || month > currentMonth));
}

export function computeTenantBalanceSummary(
  tenant: Tenant,
  targetMonth: string,
  payments: Payment[],
  roomHistory: RoomHistoryEntry[],
  currentMonth = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7)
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
      : ym === targetMonth && canCarryStay(tenant, ym, currentMonth, snapshotExistsForMonth)
      ? Number(tenant.rentAmount || 0)
      : 0;

    const paid = tenantPayments
      .filter((p) => getPaymentBillingMonth(p) === ym)
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);

    const rawBalance = expected - paid;
    return {
      customReason: histForMonth.find(h => h.custom_rent_reason)?.custom_rent_reason || undefined,
      nextCycleStart: histForMonth.find(h => h.next_cycle_start)?.next_cycle_start || undefined,
      recordedCharge: hasHist,
      waiver: expected === 0 ? histForMonth.filter(h => Number(h.waived_rent) > 0)
        .sort((a,b) => Number(b.waived_rent) - Number(a.waived_rent))[0] : undefined,
      month: ym,
      monthLabel: formatBillingMonthShort(ym),
      expected,
      paid,
      rawBalance,
      remainingDue: Math.max(0, rawBalance),
    };
  });

  // Allocate any later surplus payments FIFO against oldest prior unpaid balances
  let creditPool = 0;
  for (const item of items) {
    // A projected future charge must not silently reallocate advance money to old bills.
    if (!item.recordedCharge && item.month > currentMonth) continue;
    if (item.expected > 0 && item.rawBalance < 0) {
      creditPool += Math.abs(item.rawBalance);
      item.remainingDue = 0;
    }
  }

  for (const item of items) {
    if (item.remainingDue > 0 && creditPool > 0) {
      const applied = Math.min(item.remainingDue, creditPool);
      item.remainingDue -= applied;
      creditPool -= applied;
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
  };
}
