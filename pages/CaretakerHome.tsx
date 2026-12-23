import React, { useMemo, useState } from 'react';
import { BedDouble, Eye, IndianRupee, LogOut, Phone, RefreshCw, Search } from 'lucide-react';
import BrandMark from '../components/BrandMark';
import ThemeToggle from '../components/ThemeToggle';
import { ListRowsSkeleton } from '../components/ui/skeleton';
import { useAuth } from '../context/AuthContext';
import { useSupabase } from '../hooks/useSupabase';
import { computeTenantBalanceSummary, formatBillingMonthShort } from '../lib/balances';
import { dueMonthsText } from '../lib/rentReminder';
import { Payment, Room, RoomHistoryEntry, Tenant } from '../types';
import { cn } from '@/lib/utils';

/**
 * The caretaker's screen. It only shows things: vacant beds, whose rent is pending,
 * who hasn't filled the KYC form and who lives in each room. There is no button here that changes data, and the server
 * refuses every change from this login anyway.
 */

type Tab = 'pending' | 'kyc' | 'vacant' | 'rooms';

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function roomCapacity(room: Room): number {
  const t = (room.type || '').toLowerCase();
  return Number(room.capacity) || (t.includes('triple') ? 3 : t.includes('double') ? 2 : 1);
}

function phoneDigits(phone: string | null | undefined): string {
  const ten = String(phone || '').replace(/\D/g, '').slice(-10);
  return ten.length === 10 ? ten : '';
}

function promisedText(t: Tenant, month: string): string {
  if (!t.followup_date) return '';
  const day = String(t.followup_date).slice(0, 10);
  if (day.slice(0, 7) < month) return '';
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  return `Said they'll pay by ${date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
}

const CallButton: React.FC<{ phone?: string | null; name: string }> = ({ phone, name }) => {
  const digits = phoneDigits(phone);
  if (!digits) return null;
  return (
    <a
      href={`tel:${digits}`}
      aria-label={`Call ${name}`}
      className="size-10 shrink-0 rounded-full bg-card border border-border/80 flex items-center justify-center text-foreground active:scale-95 transition-transform"
    >
      <Phone className="size-4" />
    </a>
  );
};

type PendingRow = {
  tenant: Tenant;
  due: number;
  olderDue: number;
  olderMonths: string[];
  thisMonthDue: number;
  months: string;
};

const PendingSection: React.FC<{
  title: string;
  note?: string;
  rows: PendingRow[];
  month: string;
  empty: string;
  showSplit?: boolean;
}> = ({ title, note, rows, month, empty, showSplit }) => {
  const total = rows.reduce((sum, r) => sum + r.due, 0);
  return (
    <section>
      <div className="flex items-baseline justify-between gap-2 px-1 mb-2">
        <h2 className="text-sm font-semibold">
          {title} <span className="text-muted-foreground font-normal">{rows.length}</span>
        </h2>
        <span className="text-xs text-muted-foreground">
          {rows.length > 0 ? `${rupees(total)}${note ? ` · ${note}` : ''}` : ''}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground px-1">{empty}</p>
      ) : (
        <ul className="divide-y divide-border rounded-2xl bg-card border border-border/80">
          {rows.map(({ tenant, due, olderDue, olderMonths, thisMonthDue, months }) => {
            const promise = promisedText(tenant, month);
            const detail = showSplit
              ? `${olderMonths.map(formatBillingMonthShort).join(' + ')} ${rupees(olderDue)}` +
                (thisMonthDue > 0 ? ` · ${formatBillingMonthShort(month)} ${rupees(thisMonthDue)}` : '')
              : months;
            return (
              <li key={String(tenant.id)} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium truncate">{tenant.name}</span>
                    <span className="font-semibold shrink-0">{rupees(due)}</span>
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    Room {tenant.roomNumber || '–'} · {detail}
                  </div>
                  {promise && <div className="text-xs text-amber-600 dark:text-amber-400">{promise}</div>}
                </div>
                <CallButton phone={tenant.phone} name={tenant.name} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

const CaretakerHome: React.FC = () => {
  const { signOut } = useAuth();
  const [tab, setTab] = useState<Tab>('pending');
  const [query, setQuery] = useState('');

  const rooms = useSupabase<Room>('rooms');
  const tenants = useSupabase<Tenant>('tenants');
  const payments = useSupabase<Payment>('payments');
  const history = useSupabase<RoomHistoryEntry>('room_history');
  const loading = rooms.loading || tenants.loading || payments.loading || history.loading;
  const [refreshing, setRefreshing] = useState(false);

  const month = thisMonth();
  const living = useMemo(() => tenants.data.filter((t) => t.status !== 'Left'), [tenants.data]);

  const pending = useMemo(
    () =>
      living
        .map((t) => {
          const summary = computeTenantBalanceSummary(t, month, payments.data, history.data);
          const olderMonths = summary.previousDueItems.map((i) => i.month).sort();
          return {
            tenant: t,
            due: summary.totalPending,
            olderDue: summary.previousPendingTotal,
            olderMonths,
            thisMonthDue: summary.currentMonthBalance,
            months: dueMonthsText(summary, month),
          };
        })
        .filter((p) => p.due > 0),
    [living, payments.data, history.data, month]
  );

  // Owes for an earlier month: longest unpaid first, then the bigger amount.
  const olderPending = useMemo(
    () =>
      pending
        .filter((p) => p.olderDue > 0)
        .sort(
          (a, b) =>
            (a.olderMonths[0] || '').localeCompare(b.olderMonths[0] || '') || b.olderDue - a.olderDue
        ),
    [pending]
  );
  // Owes only for this month: bigger amount first.
  const currentOnlyPending = useMemo(
    () => pending.filter((p) => p.olderDue <= 0).sort((a, b) => b.due - a.due),
    [pending]
  );

  const roomRows = useMemo(
    () =>
      [...rooms.data]
        .map((room) => {
          const num = String(room.number || (room as any).roomNumber || '');
          const people = living.filter((t) => String(t.roomNumber) === num);
          const cap = roomCapacity(room);
          const dbOcc = Number((room as any).current_occupancy ?? room.currentOccupancy ?? 0);
          const taken = Math.min(
            cap,
            room.status === 'Occupied' ? Math.max(people.length, dbOcc, cap) : Math.max(people.length, dbOcc)
          );
          return { room, num, people, cap, free: Math.max(0, cap - taken) };
        })
        .sort((a, b) => a.num.localeCompare(b.num, undefined, { numeric: true })),
    [rooms.data, living]
  );

  // The server works this out and sends only yes or no. A copy saved on the phone
  // before that existed has no answer, so don't show it as "everyone has filled it".
  const kycKnown = living.length === 0 || living.some((t) => typeof t.kyc_pending === 'boolean');
  const kycPending = useMemo(
    () =>
      living
        .filter((t) => t.kyc_pending)
        .sort(
          (a, b) =>
            String(a.roomNumber || '').localeCompare(String(b.roomNumber || ''), undefined, { numeric: true }) ||
            (a.name || '').localeCompare(b.name || '')
        ),
    [living]
  );

  const vacant = roomRows.filter((r) => r.free > 0);
  const vacantBeds = vacant.reduce((sum, r) => sum + r.free, 0);
  const pendingTotal = pending.reduce((sum, p) => sum + p.due, 0);
  const pendingIds = new Set(pending.map((p) => String(p.tenant.id)));

  const q = query.trim().toLowerCase();
  const matches = (name: string, room: string) =>
    !q || name.toLowerCase().includes(q) || room.toLowerCase().includes(q);

  const kycRows = kycPending.filter((t) => matches(t.name || '', String(t.roomNumber || '')));

  const refreshAll = async () => {
    setRefreshing(true);
    try {
      await Promise.all([rooms.refresh(), tenants.refresh(), payments.refresh(), history.refresh()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
    } catch {
      localStorage.removeItem('pg_user_email');
      localStorage.removeItem('pg_user_role');
      window.location.hash = '#/login';
    }
  };

  const tabs: Array<{ id: Tab; label: string; count: number | string }> = [
    { id: 'pending', label: 'Pending', count: pending.length },
    { id: 'kyc', label: 'KYC', count: kycKnown ? kycPending.length : '' },
    { id: 'vacant', label: 'Vacant', count: vacantBeds },
    { id: 'rooms', label: 'Rooms', count: roomRows.length },
  ];

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 bg-background/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="max-w-2xl mx-auto flex items-center justify-between px-4 h-14">
          <div className="flex items-center gap-1.5 min-w-0">
            <BrandMark className="size-9" />
            <span className="text-[15px] font-semibold tracking-tight truncate">Ashirwad PG</span>
            <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
              <Eye className="size-3" /> View only
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={refreshAll}
              aria-label="Refresh"
              className="size-10 rounded-full bg-card border border-border/80 flex items-center justify-center text-foreground active:scale-95 transition-transform"
            >
              <RefreshCw className={cn('size-4', refreshing && 'animate-spin')} />
            </button>
            <ThemeToggle size={26} />
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="size-10 rounded-full bg-card border border-border/80 flex items-center justify-center text-foreground active:scale-95 transition-transform"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pb-16">
        <div className="grid grid-cols-2 gap-3 mt-2">
          <button
            type="button"
            onClick={() => setTab('vacant')}
            className="text-left rounded-2xl bg-card border border-border/80 p-4"
          >
            <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
              <BedDouble className="size-4" /> Vacant beds
            </div>
            <div className="text-2xl font-semibold mt-1">{loading ? '–' : vacantBeds}</div>
            <div className="text-xs text-muted-foreground">
              {loading ? '' : `in ${vacant.length} room${vacant.length === 1 ? '' : 's'}`}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setTab('pending')}
            className="text-left rounded-2xl bg-card border border-border/80 p-4"
          >
            <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
              <IndianRupee className="size-4" /> Rent pending
            </div>
            <div className="text-2xl font-semibold mt-1">{loading ? '–' : pending.length}</div>
            <div className="text-xs text-muted-foreground">{loading ? '' : `${rupees(pendingTotal)} in all`}</div>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-1 rounded-full bg-muted p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'rounded-full py-2 text-[13px] sm:text-sm font-medium whitespace-nowrap transition-colors',
                tab === t.id ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground'
              )}
            >
              {t.label}
              {!loading && <span className="ml-1 text-xs text-muted-foreground">{t.count}</span>}
            </button>
          ))}
        </div>

        {tab !== 'vacant' && (
          <label className="mt-3 flex items-center gap-2 rounded-full bg-card border border-border/80 px-4 h-11">
            <Search className="size-4 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or room"
              className="flex-1 bg-transparent outline-none text-sm"
            />
          </label>
        )}

        <div className="mt-3">
          {loading ? (
            <ListRowsSkeleton rows={6} />
          ) : tab === 'pending' ? (
            pending.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Nobody has rent pending right now.</p>
            ) : (
              <div className="space-y-5">
                <PendingSection
                  title="Earlier months not paid"
                  note="Longest unpaid first"
                  rows={olderPending.filter((p) => matches(p.tenant.name || '', String(p.tenant.roomNumber || '')))}
                  month={month}
                  empty="Nobody owes for an earlier month."
                  showSplit
                />
                <PendingSection
                  title={`Only ${formatBillingMonthShort(month)} not paid`}
                  rows={currentOnlyPending.filter((p) =>
                    matches(p.tenant.name || '', String(p.tenant.roomNumber || ''))
                  )}
                  month={month}
                  empty={`Everyone else has paid for ${formatBillingMonthShort(month)}.`}
                />
              </div>
            )
          ) : tab === 'kyc' ? (
            !kycKnown ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                Couldn't load the KYC list. Tap refresh at the top.
              </p>
            ) : kycPending.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Everyone has filled the KYC form.</p>
            ) : (
              <section>
                <div className="flex items-baseline justify-between gap-2 px-1 mb-2">
                  <h2 className="text-sm font-semibold">KYC form not filled</h2>
                  <span className="text-xs text-muted-foreground">
                    {kycPending.length} of {living.length} tenants
                  </span>
                </div>
                {kycRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground px-1">No match in this list.</p>
                ) : (
                  <ul className="divide-y divide-border rounded-2xl bg-card border border-border/80">
                    {kycRows.map((t) => (
                      <li key={String(t.id)} className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium truncate">{t.name}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            Room {t.roomNumber || '–'}
                            {t.status === 'Notice Period' && ' · leaving soon'}
                          </div>
                        </div>
                        <CallButton phone={t.phone} name={t.name} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )
          ) : tab === 'vacant' ? (
            vacant.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Every bed is taken.</p>
            ) : (
              <ul className="divide-y divide-border rounded-2xl bg-card border border-border/80">
                {vacant.map((r) => (
                  <li key={r.num} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="font-medium">Room {r.num}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.room.type} · floor {r.room.floor ?? '–'}
                        {r.people.length > 0 && ` · with ${r.people.map((p) => p.name).join(', ')}`}
                      </div>
                    </div>
                    <span className="text-sm font-semibold shrink-0">
                      {r.free === r.cap ? 'Empty' : `${r.free} bed${r.free === 1 ? '' : 's'} free`}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <ul className="divide-y divide-border rounded-2xl bg-card border border-border/80">
              {roomRows
                .filter((r) => matches(r.people.map((p) => p.name).join(' '), r.num))
                .map((r) => (
                  <li key={r.num} className="px-4 py-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">Room {r.num}</span>
                      <span className="text-xs text-muted-foreground">
                        {r.room.type}
                        {r.free > 0 && ` · ${r.free} free`}
                      </span>
                    </div>
                    {r.people.length === 0 ? (
                      <div className="text-xs text-muted-foreground">Nobody living here</div>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {r.people.map((t) => (
                          <li key={String(t.id)} className="flex items-center justify-between gap-2">
                            <span className="text-sm truncate">{t.name}</span>
                            <span
                              className={cn(
                                'text-xs shrink-0',
                                pendingIds.has(String(t.id)) ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'
                              )}
                            >
                              {pendingIds.has(String(t.id)) ? 'Rent pending' : 'Paid up'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
            </ul>
          )}
        </div>
      </main>
    </div>
  );
};

export default CaretakerHome;
