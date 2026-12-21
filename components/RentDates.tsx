import React, { useEffect, useState } from 'react';
import type { Tenant, Payment, RoomHistoryEntry } from '../types';
import { computeTenantBalanceSummary } from '../lib/balances';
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

export function RentDates({ tenant, payments, roomHistory }: {
  tenant: Tenant; payments: Payment[]; roomHistory?: RoomHistoryEntry[];
}) {
  const today = useToday();
  const cycle = rentSchedule(tenant, payments, today, roomHistory &&
    computeTenantBalanceSummary(tenant, today.slice(0, 7), payments, roomHistory).allMonthItems);
  if (!cycle) return null;
  return <section className="paper p-4 space-y-2" aria-label="Rent schedule">
    <div className="flex items-center justify-between flex-wrap gap-1">
      <h3 className="text-sm font-semibold">{cycle.overdueAmount > 0 ? 'Rent due since' : cycle.paid ? 'Next rent due' : 'First rent due'}</h3>
      <span className={'text-xs font-semibold ' + (cycle.group === 'Overdue' ? 'amber' : '')}>{cycle.label}</span>
    </div>
    <p className="text-2xl tracking-tight font-bold">{rentDate(cycle.due)}</p>
    <p className="text-sm text-muted-foreground">Rent start · {rentDate(cycle.start)}</p>
    <p className="text-xs text-muted-foreground">{cycle.fixed ? 'Due on the 1st of each month' : cycle.paid ? (roomHistory ? 'One month after the last rent cleared in full' : 'Based on the last rent payment') : 'Based on joining date · No rent recorded'}</p>
  </section>;
}
