import React, { useEffect, useState } from 'react';
import type { Tenant, Payment } from '../types';
import { indiaToday, rentDate, rentSchedule } from '../lib/rentSchedule';
import { Entry, OwnerSheet } from './OwnerWorkspace';

function useToday() {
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

export function RentDates({ tenant, payments }: { tenant: Tenant; payments: Payment[] }) {
  const cycle = rentSchedule(tenant, payments, useToday());
  if (!cycle) return null;
  return <section className="paper p-4 space-y-2" aria-label="Rent schedule">
    <div className="flex items-center justify-between flex-wrap gap-1">
      <h3 className="text-sm font-semibold">{cycle.paid ? 'Next rent due' : 'First rent due'}</h3>
      <span className={'text-xs font-semibold ' + (cycle.group === 'Overdue' ? 'amber' : '')}>{cycle.label}</span>
    </div>
    <p className="text-2xl tracking-tight font-bold">{rentDate(cycle.due)}</p>
    <p className="text-sm text-muted-foreground">Rent start · {rentDate(cycle.start)}</p>
    <p className="text-xs text-muted-foreground">{cycle.fixed ? 'Due on the 1st of each month' : cycle.paid ? 'Based on the last rent payment' : 'Based on joining date · No rent recorded'}</p>
  </section>;
}

const filters = ['Due today', 'Next 7 days', 'Overdue'];
export function RentScheduleCard({ tenants, payments, onSelect }: {
  tenants: Tenant[]; payments: Payment[]; onSelect: (tenant: Tenant) => void;
}) {
  const today = useToday();
  const [filter, setFilter] = useState('');
  const rows = React.useMemo(() => tenants.flatMap(tenant => {
    const cycle = rentSchedule(tenant, payments, today);
    return cycle ? [{ tenant, ...cycle }] : [];
  }).sort((a, b) => a.due.localeCompare(b.due)), [today, tenants, payments]);
  const visible = rows.filter(row => filter === 'All' || row.group === filter);
  const close = () => setFilter('');
  return <section className="paper p-4" aria-label="Rent schedule">
    <div className="flex items-center justify-between">
      <h2 className="font-semibold">Rent schedule</h2>
      <button type="button" className="text-sm font-semibold py-2" onClick={() => setFilter('All')}>View all ›</button>
    </div>
    <p className="text-xs text-muted-foreground">As of {rentDate(today)} · Based on rent receipts</p>
    <div className="grid grid-cols-3 divide-x divide-border mt-4">
      {filters.map(key => <button type="button" key={key} className="flex flex-col items-center gap-1 text-xs" onClick={() => setFilter(key)}>
        <strong className={'text-2xl ' + (key === 'Overdue' ? 'amber' : '')}>{rows.filter(r => r.group === key).length}</strong>
        {key}
      </button>)}
    </div>
    <OwnerSheet open={!!filter} close={close} tag="Rent schedule" title={filter === 'All' ? 'All rent dates' : filter}
      description={rentDate(today) + ' · ' + visible.length + ' residents · Dates are separate from ledger balances.'}
      footer={<button onClick={close}>Done</button>}>
      <div className="paper entries">
        {visible.map(row => <Entry key={row.tenant.id} title={row.tenant.name} detail={'Room ' + (row.tenant.roomNumber || '—')}
          amount={rentDate(row.due)} note={row.label} onClick={() => { close(); onSelect(row.tenant); }}/>)}
        {!visible.length && <p>No rent dates in this group.</p>}
      </div>
    </OwnerSheet>
  </section>;
}
