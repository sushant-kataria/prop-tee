import React, { useEffect, useState } from 'react';
import type { Tenant, Payment, RoomHistoryEntry } from '../types';
import { computeTenantBalanceSummary, formatBillingMonthShort } from '../lib/balances';
import { useSupabase } from '../hooks/useSupabase';
import { indiaToday, rentDate, rentSchedule } from '../lib/rentSchedule';

export function useToday() {
  const [today, setToday] = useState(indiaToday);
  useEffect(() => {
    const refresh = () => setToday(indiaToday());
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return today;
}

type RentDatesProps = { tenant: Tenant; payments: Payment[]; roomHistory?: RoomHistoryEntry[] };

function useCycle({ tenant, payments, roomHistory }: RentDatesProps) {
  const today = useToday();
  return rentSchedule(tenant, payments, today, roomHistory &&
    computeTenantBalanceSummary(tenant, today.slice(0, 7), payments, roomHistory).allMonthItems);
}

/** The resident's own due date, shown right under the amount they owe. */
export function RentDueLine({ owed, ...props }: RentDatesProps & { owed: number }) {
  const cycle = useCycle(props);
  if (!cycle || (owed <= 0 && !(Number(props.tenant.rentAmount) > 0))) return null;
  const heading = owed <= 0 ? 'Next rent due' : cycle.overdueAmount > 0 ? 'Due since' : 'Due on';
  return <div className="text-sm">
    <p><span className="font-semibold">{heading} {rentDate(cycle.due)}</span> · <span className={cycle.group === 'Overdue' ? 'amber font-medium' : 'text-muted-foreground'}>{cycle.label}</span></p>
    {cycle.latest && <p className="text-muted-foreground">{formatBillingMonthShort(cycle.latest.month)} rent due {rentDate(cycle.latest.due)}</p>}
  </div>;
}

export function RentDates(props: RentDatesProps) {
  const { roomHistory } = props;
  const cycle = useCycle(props);
  if (!cycle) return null;
  return <section className="paper p-4 space-y-2" aria-label="Rent schedule">
    <div className="flex items-center justify-between flex-wrap gap-1">
      <h3 className="text-sm font-semibold">{cycle.overdueAmount > 0 ? 'Rent due since' : cycle.paid ? 'Next rent due' : 'First rent due'}</h3>
      <span className={'text-xs font-semibold ' + (cycle.group === 'Overdue' ? 'amber' : '')}>{cycle.label}</span>
    </div>
    <p className="text-2xl tracking-tight font-bold">{rentDate(cycle.due)}</p>
    {cycle.latest && <p className="text-sm">{formatBillingMonthShort(cycle.latest.month)} rent due {rentDate(cycle.latest.due)}</p>}
    <p className="text-sm text-muted-foreground">Rent start · {rentDate(cycle.start)}</p>
    <p className="text-xs text-muted-foreground">{cycle.fixed ? 'Due on the 1st of each month' : cycle.paid ? (roomHistory ? 'One month after the last rent cleared in full' : 'Based on the last rent payment') : 'Based on joining date · No rent recorded'}</p>
  </section>;
}

/** For owner screens that open a tenant without the ledger at hand, so the date is the same everywhere. */
export function OwnerRentDates({ tenant }: { tenant: Tenant }) {
  const { data: payments, loading: l1 } = useSupabase<Payment>('payments');
  const { data: roomHistory, loading: l2 } = useSupabase<RoomHistoryEntry>('room_history');
  if (l1 || l2) return null;
  return <RentDates tenant={tenant} payments={payments} roomHistory={roomHistory}/>;
}
