import React, { useMemo, useState } from 'react';
import { ChevronRight, IndianRupee } from 'lucide-react';
import type { Payment, RoomHistoryEntry, Tenant } from '../types';
import { formatBillingMonthShort } from '../lib/balances';
import { collectList, CollectRow } from '../lib/collectToday';
import { rentReminderLink, rentReminderText } from '../lib/rentReminder';
import { dueText, shortRentDate as dayMonth } from '../lib/rentSchedule';
import { rupees } from './OwnerInsights';
import { Amount, Entry, OwnerSheet } from './OwnerWorkspace';
import RecordPaymentModal from './RecordPaymentModal';
import { useToday } from './RentDates';
import { WhatsAppIcon } from './ui/whatsapp-icon';

const SHORT = 5;

/** Why this person is on the list, in one line. */
function reason(row: CollectRow, today: string) {
  if (row.promised) return row.promise === today ? 'Promised today' : 'Promised ' + dayMonth(row.promise);
  return row.cycle.label;
}

/** One list of who to ask for rent today. Replaces the rent schedule and promised payments cards. */
export default function CollectToday({ tenants, payments, roomHistory, onOpenTenant }: {
  tenants: Tenant[]; payments: Payment[]; roomHistory: RoomHistoryEntry[]; onOpenTenant: (tenant: Tenant) => void;
}) {
  const today = useToday();
  const [all, setAll] = useState(false);
  const [comingOpen, setComingOpen] = useState(false);
  const [paying, setPaying] = useState<CollectRow | null>(null);
  const list = useMemo(() => collectList(tenants, payments, roomHistory, today), [tenants, payments, roomHistory, today]);
  const total = list.today.reduce((sum, row) => sum + row.amount, 0);
  const comingTotal = list.coming.reduce((sum, row) => sum + row.amount, 0);
  const visible = all ? list.today : list.today.slice(0, SHORT);
  // A payment is recorded against one month, so start with the oldest one still owed.
  const oldest = paying?.summary.allMonthItems.find(i => i.month === paying.months[0]);

  return <section className="paper" aria-label="Collect today">
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="font-semibold">Collect today</h2>
        <small>{list.today.length} {list.today.length === 1 ? 'person' : 'people'} · {dayMonth(today)}</small>
      </div>
      <strong className="text-2xl tracking-tight amber tabular-nums"><Amount value={total}/></strong>
    </div>

    <div className="divide-y divide-border mt-2">
      {visible.map(row => {
        const { tenant } = row;
        const link = rentReminderLink(tenant.phone, rentReminderText({
          name: tenant.name,
          room: String(tenant.roomNumber || ''),
          amount: row.amount,
          months: row.months.map(formatBillingMonthShort).join(' + '),
          promisedDate: row.promised ? row.promise : null,
        }));
        return <div key={tenant.id} className="flex items-center gap-2 py-3">
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpenTenant(tenant)}>
            <span className="flex items-baseline justify-between gap-2">
              <b className="truncate text-sm font-semibold">{tenant.name}</b>
              <b className="text-sm font-semibold tabular-nums shrink-0">{rupees(row.amount)}</b>
            </span>
            <small className="truncate">
              Room {tenant.roomNumber || '—'} · <span className="amber font-medium">{reason(row, today)}</span>
            </small>
            <small>Rent due {dueText(row.cycle)}</small>
            {row.owed > row.amount && <small>{rupees(row.owed - row.amount)} more, not due yet</small>}
          </button>
          {link && <a href={link} target="_blank" rel="noopener noreferrer"
            className="size-11 rounded-full bg-[#25D366] text-white grid place-items-center shrink-0 active:scale-95 transition"
            aria-label={'WhatsApp reminder to ' + tenant.name} title="WhatsApp reminder">
            <WhatsAppIcon className="size-5"/>
          </a>}
          <button type="button" onClick={() => setPaying(row)}
            className="size-11 rounded-full bg-primary text-primary-foreground grid place-items-center shrink-0 active:scale-95 transition"
            aria-label={'Record payment from ' + tenant.name} title="Record payment">
            <IndianRupee className="size-[18px]"/>
          </button>
        </div>;
      })}
      {!visible.length && <p className="text-sm text-muted-foreground py-4">Nobody to ask today.</p>}
    </div>

    {list.today.length > SHORT && <button type="button" className="w-full h-11 rounded-full bg-secondary text-sm font-semibold"
      onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show all ' + list.today.length}</button>}
    {list.coming.length > 0 && <button type="button" className="w-full flex items-center justify-between gap-2 pt-3 text-sm text-left"
      onClick={() => setComingOpen(true)}>
      <span>Coming next · {list.coming.length} {list.coming.length === 1 ? 'person' : 'people'}</span>
      <span className="flex items-center gap-1 font-semibold tabular-nums">{rupees(comingTotal)}<ChevronRight className="size-4"/></span>
    </button>}

    <OwnerSheet open={comingOpen} close={() => setComingOpen(false)} tag="Rent" title="Coming next"
      description="They owe rent, but it isn't due yet or they promised a later day."
      footer={<button onClick={() => setComingOpen(false)}>Done</button>}>
      <div className="paper entries">
        {list.coming.map(row => <Entry key={row.tenant.id} title={row.tenant.name}
          detail={'Room ' + (row.tenant.roomNumber || '—') + ' · ' + (row.promise ? 'Promised ' + dayMonth(row.promise) + ' · ' : '') + 'Rent due ' + dueText(row.cycle)}
          amount={rupees(row.amount)} onClick={() => { setComingOpen(false); onOpenTenant(row.tenant); }}/>)}
      </div>
    </OwnerSheet>
    <RecordPaymentModal isOpen={!!paying} onClose={() => setPaying(null)} preselectedTenant={paying?.tenant}
      defaultMonth={oldest?.month} defaultAmount={oldest?.remainingDue}/>
  </section>;
}
