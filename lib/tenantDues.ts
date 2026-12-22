import type { Payment, RoomHistoryEntry, Tenant } from '../types';
import { computeTenantBalanceSummary } from './balances';

/** What GET /my/dashboard returns for the signed-in resident. */
export interface MyDues {
  payments: Payment[];
  /** Only this resident's own monthly charges. */
  roomHistory?: RoomHistoryEntry[];
  /** Whether the month's rent has been charged to anyone yet; decides if a missing charge means ₹0. */
  monthBilled?: boolean;
}

/** The resident's dues, worked out by the same ledger as the owner's screens. */
export function tenantDues(tenant: Tenant, { payments, roomHistory = [], monthBilled }: MyDues, today: string) {
  const month = today.slice(0, 7);
  const ledger = monthBilled
    ? [...roomHistory, { tenant_id: null, tenant_name: '', room_number: '', event_type: 'Stay', billing_month: month }]
    : roomHistory;
  const summary = computeTenantBalanceSummary(tenant, month, payments, ledger);
  const unpaid = summary.allMonthItems.filter(i => i.remainingDue > 0)
    .sort((a, b) => a.month.localeCompare(b.month));
  return { month, ledger, summary, unpaid, total: summary.totalPending };
}
