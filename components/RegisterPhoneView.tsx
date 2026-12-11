import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Pencil, Phone, Plus, Search, UserRound } from 'lucide-react';
import EditPaymentSheet from './EditPaymentSheet';
import { Payment, Room, Tenant } from '../types';
import type { RegisterRow } from '../pages/MonthRegister';
import {
  BottomSheet,
  BottomSheetBody,
  BottomSheetContent,
  BottomSheetHeader,
} from '@/components/ui/bottom-sheet';
import { apiRequest, invalidateTables } from '../lib/api';
import { toast } from '../lib/toast';

export type RegisterFilter = 'All' | 'Paid' | 'Pending' | 'Vacant' | 'Cash' | 'YB' | 'SBI';

interface MonthStats {
  totalPaid: number;
  cash: number;
  yb: number;
  sbi: number;
  otherUpi: number;
  totalPending: number;
  pendingCount: number;
}

interface Props {
  monthTitle: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  canGoNext: boolean;
  stats: MonthStats;
  rows: RegisterRow[];
  unpaidSharedRooms: Set<string>;
  monthPayments: Payment[];
  searchTerm: string;
  onSearch: (value: string) => void;
  filter: RegisterFilter;
  onFilter: (value: RegisterFilter) => void;
  onRecordPayment: (tenant: Tenant | null) => void;
  onOpenTenant: (tenant: Tenant) => void;
  onOpenRoom: (room: Room) => void;
}

const FILTERS: { value: RegisterFilter; label: string }[] = [
  { value: 'All', label: 'All' },
  { value: 'Pending', label: 'Due' },
  { value: 'Paid', label: 'Paid' },
  { value: 'Cash', label: 'Cash' },
  { value: 'YB', label: 'YES Bank' },
  { value: 'SBI', label: 'SBI' },
  { value: 'Vacant', label: 'Vacant' },
];

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

const shortDay = (iso: string) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '';
  return new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const modeLabel = (method: string) => {
  if (method === 'UPI (YES BANK)') return 'YES Bank';
  if (method === 'UPI (SBI)') return 'SBI';
  return method || '';
};

type Tone = 'paid' | 'due' | 'neutral';
const TONE: Record<Tone, string> = {
  paid: 'bg-lavender text-lavender-foreground',
  due: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  neutral: 'bg-secondary text-muted-foreground',
};

function describe(row: RegisterRow, unpaidShared: Set<string>): { detail: string; status: string; tone: Tone } {
  if (row.rowKind === 'vacant') {
    return { detail: row.tenantName === 'Vacant Bed' ? 'One bed free' : 'Room free', status: 'Vacant', tone: 'neutral' };
  }
  if (row.rowKind === 'transferred') {
    return { detail: row.transferLabel || 'Moved rooms', status: 'Moved', tone: 'neutral' };
  }
  let detail: string;
  if (row.installments.length > 1) {
    detail = `${row.installments.map(rupees).join(' + ')} · ${row.dates.join(', ')}`;
  } else if (row.paidAmount > 0) {
    detail = [`Paid ${rupees(row.paidAmount)}`, row.dates[0], row.modes[0] === 'YB' ? 'YES Bank' : row.modes[0]]
      .filter(Boolean)
      .join(' · ');
  } else if (row.tenant?.followup_label) {
    detail = `Promised to pay by ${row.tenant.followup_label}`;
  } else {
    detail = 'No payment yet';
  }
  if (row.balance > 0) return { detail, status: `${rupees(row.balance)} due`, tone: 'due' };
  if (row.upcomingDueDate) {
    return {
      detail: row.paidAmount > 0 ? detail : `Rent due on ${shortDay(row.upcomingDueDate)}`,
      status: `Due ${shortDay(row.upcomingDueDate)}`,
      tone: 'neutral',
    };
  }
  if (row.expectedRent === 0 && row.paidAmount === 0 && unpaidShared.has(row.roomNum)) {
    return { detail: 'Shares the room rent', status: 'Due', tone: 'due' };
  }
  if (row.expectedRent === 0 && row.paidAmount === 0) {
    return { detail: 'Shares the room rent', status: 'Paid', tone: 'paid' };
  }
  return { detail, status: 'Paid', tone: 'paid' };
}

const FLOOR_NAMES = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor'];
const floorName = (floor: unknown) => {
  const n = Number(floor);
  if (!Number.isFinite(n) || n < 0) return '';
  return FLOOR_NAMES[n] || `Floor ${n}`;
};

const RegisterPhoneView: React.FC<Props> = ({
  monthTitle,
  onPrevMonth,
  onNextMonth,
  canGoNext,
  stats,
  rows,
  unpaidSharedRooms,
  monthPayments,
  searchTerm,
  onSearch,
  filter,
  onFilter,
  onRecordPayment,
  onOpenTenant,
  onOpenRoom,
}) => {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [promiseDate, setPromiseDate] = useState('');
  const [savingPromise, setSavingPromise] = useState(false);
  const [editingPay, setEditingPay] = useState<Payment | null>(null);

  const visible = useMemo(() => rows.filter((r) => r.rowKind !== 'full_double_spacer'), [rows]);
  const open = useMemo(() => visible.find((r) => r.key === openKey) || null, [visible, openKey]);

  useEffect(() => {
    setPromiseDate(open?.tenant?.followup_date ? String(open.tenant.followup_date).slice(0, 10) : '');
  }, [open?.key, open?.tenant?.followup_date]);

  const openPays = useMemo(
    () =>
      open?.tenant
        ? monthPayments
            .filter((p) => String(p.tenantId) === String(open.tenant!.id))
            .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        : [],
    [open, monthPayments]
  );

  const savePromise = async () => {
    if (!open?.tenant) return;
    setSavingPromise(true);
    try {
      const label = promiseDate
        ? new Date(`${promiseDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
        : null;
      await apiRequest(`/admin/tenants/${open.tenant.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ followup_date: promiseDate || null, followup_label: label }),
      });
      invalidateTables('tenants');
      toast(promiseDate ? `Pay-by date set to ${label}` : 'Pay-by date removed');
    } catch (err: any) {
      toast(err?.message || 'Could not save the date.');
    } finally {
      setSavingPromise(false);
    }
  };

  const upiTotal = stats.yb + stats.sbi + stats.otherUpi;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[30px] leading-tight font-semibold tracking-tight text-foreground">Month register</h1>
        <button
          type="button"
          aria-label="Add payment"
          onClick={() => onRecordPayment(null)}
          className="size-11 rounded-full bg-secondary text-foreground flex items-center justify-center active:scale-95 transition-transform"
        >
          <Plus className="size-5" />
        </button>
      </div>

      <div className="flex items-center justify-between h-13 rounded-2xl bg-card border border-border px-1">
        <button
          type="button"
          aria-label="Previous month"
          onClick={onPrevMonth}
          className="size-11 rounded-full flex items-center justify-center text-muted-foreground active:bg-secondary"
        >
          <ChevronLeft className="size-5" />
        </button>
        <span className="text-lg font-medium text-foreground">{monthTitle}</span>
        <button
          type="button"
          aria-label="Next month"
          onClick={onNextMonth}
          disabled={!canGoNext}
          className="size-11 rounded-full flex items-center justify-center text-muted-foreground active:bg-secondary disabled:opacity-30"
        >
          <ChevronRight className="size-5" />
        </button>
      </div>

      <div className="rounded-[20px] bg-card border border-border px-5 py-4 space-y-3">
        <div>
          <p className="text-sm text-muted-foreground">Collected</p>
          <p className="text-[34px] leading-tight font-semibold tracking-tight text-foreground">{rupees(stats.totalPaid)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onFilter('Pending')}
            className={`h-9 px-3.5 rounded-full text-sm font-medium ${TONE.due}`}
          >
            {rupees(stats.totalPending)} due · {stats.pendingCount}
          </button>
          <span className="h-9 px-3.5 rounded-full text-sm bg-secondary text-foreground/80 inline-flex items-center">
            Cash {rupees(stats.cash)}
          </span>
          <span className="h-9 px-3.5 rounded-full text-sm bg-secondary text-foreground/80 inline-flex items-center">
            UPI {rupees(upiTotal)}
          </span>
        </div>
      </div>

      <label className="flex items-center gap-2.5 h-13 rounded-full bg-card border border-border px-4">
        <Search className="size-5 text-muted-foreground shrink-0" aria-hidden="true" />
        <input
          value={searchTerm}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Find a room or name"
          aria-label="Find a room or name"
          className="flex-1 min-w-0 bg-transparent text-base text-foreground placeholder:text-muted-foreground outline-none"
        />
      </label>

      <div className="no-scrollbar -mx-4 px-4 flex gap-2 overflow-x-auto">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => onFilter(f.value)}
            className={`shrink-0 h-10 px-4 rounded-full text-sm font-medium transition-colors ${
              filter === f.value ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground/80'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div>
        {visible.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Nothing matches for {monthTitle}.</p>
        ) : (
          visible.map((row, i) => {
            const d = describe(row, unpaidSharedRooms);
            const kind = String(row.room.type || '').toLowerCase();
            const floor = floorName(row.room.floor);
            const showFloor = floor && (i === 0 || floorName(visible[i - 1].room.floor) !== floor);
            return (
              <React.Fragment key={row.key}>
              {showFloor && (
                <p className="pt-4 pb-1 text-sm font-medium text-muted-foreground">{floor}</p>
              )}
              <button
                type="button"
                onClick={() => (row.rowKind === 'vacant' ? onOpenRoom(row.room) : setOpenKey(row.key))}
                className="w-full flex items-center gap-3.5 py-3 border-b border-border text-left active:bg-secondary/60 transition-colors"
              >
                <span className="shrink-0 size-13 rounded-[14px] bg-secondary flex flex-col items-center justify-center">
                  <span className="text-base font-semibold leading-none text-foreground">{row.roomNum}</span>
                  {kind && <span className="text-[12px] leading-none mt-1 text-muted-foreground">{kind}</span>}
                </span>
                <span className="flex-1 min-w-0">
                  <span
                    className={`block text-base font-medium truncate ${
                      row.rowKind === 'transferred' ? 'line-through text-muted-foreground' : 'text-foreground'
                    }`}
                  >
                    {row.rowKind === 'vacant' ? 'Empty bed' : row.tenantName}
                    {row.isLeftTenant && <span className="ml-1.5 text-sm text-muted-foreground font-normal">· left</span>}
                  </span>
                  <span className="block text-sm text-muted-foreground truncate">{d.detail}</span>
                </span>
                <span className={`shrink-0 px-3 py-1.5 rounded-full text-sm font-medium ${TONE[d.tone]}`}>{d.status}</span>
              </button>
              </React.Fragment>
            );
          })
        )}
      </div>

      <BottomSheet open={!!open} onOpenChange={(v) => !v && setOpenKey(null)}>
        <BottomSheetContent>
          {open && (
            <>
              <BottomSheetHeader
                eyebrow={`Room ${open.roomNum}${open.room.type ? ` · ${String(open.room.type).toLowerCase()}` : ''}`}
                title={open.tenantName}
              />
              <BottomSheetBody className="space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <div className="rounded-[20px] bg-secondary/70 px-5 py-4 space-y-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-base text-foreground">{monthTitle.split(' ')[0]} rent</span>
                    <span className="text-base font-medium text-foreground">{rupees(open.expectedRent)}</span>
                  </div>
                  {openPays.map((p, i) => (
                    <button
                      key={p.id ?? i}
                      type="button"
                      onClick={() => p.id && setEditingPay(p)}
                      aria-label="Edit or remove this payment"
                      className="w-full flex items-baseline justify-between gap-3 text-left -mx-1 px-1 rounded-lg active:bg-background/60"
                    >
                      <span className="text-base text-muted-foreground flex items-center gap-1.5">
                        Paid {shortDay(p.date)}
                        {modeLabel(p.method) ? ` · ${modeLabel(p.method)}` : ''}
                        <Pencil className="size-3.5 opacity-70" />
                      </span>
                      <span className="text-base text-foreground">{rupees(Number(p.amount) || 0)}</span>
                    </button>
                  ))}
                  {open.previousPendingTotal > 0 && (
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-base text-muted-foreground">Left from earlier months</span>
                      <span className="text-base text-foreground">{rupees(open.previousPendingTotal)}</span>
                    </div>
                  )}
                  <div className="h-px bg-border" />
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-base font-medium text-foreground">Still due</span>
                    <span
                      className={`text-2xl font-semibold ${
                        open.balance > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-lavender-foreground'
                      }`}
                    >
                      {open.balance > 0 ? rupees(open.balance) : 'Nothing'}
                    </span>
                  </div>
                </div>

                {open.tenant && (
                  <button
                    type="button"
                    onClick={() => {
                      const t = open.tenant;
                      setOpenKey(null);
                      onRecordPayment(t);
                    }}
                    className="w-full h-14 rounded-full bg-primary text-primary-foreground text-base font-medium active:scale-[0.98] transition-transform"
                  >
                    Record a payment
                  </button>
                )}

                <div className="grid grid-cols-2 gap-3">
                  {open.phone && open.phone !== '—' ? (
                    <a
                      href={`tel:${open.phone}`}
                      className="h-13 rounded-full bg-secondary text-foreground text-base flex items-center justify-center gap-2"
                    >
                      <Phone className="size-5" /> Call
                    </a>
                  ) : (
                    <span className="h-13 rounded-full bg-secondary text-muted-foreground text-base flex items-center justify-center">
                      No number
                    </span>
                  )}
                  {open.tenant && (
                    <button
                      type="button"
                      onClick={() => {
                        const t = open.tenant!;
                        setOpenKey(null);
                        onOpenTenant(t);
                      }}
                      className="h-13 rounded-full bg-secondary text-foreground text-base flex items-center justify-center gap-2"
                    >
                      <UserRound className="size-5" /> Profile
                    </button>
                  )}
                </div>

                {open.tenant && open.rowKind === 'tenant' && (
                  <div className="rounded-[20px] border border-border px-4 py-3 space-y-2.5">
                    <label htmlFor="promise-date" className="flex items-center gap-2 text-base text-foreground">
                      <CalendarClock className="size-5 text-muted-foreground" /> Promised to pay by
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="promise-date"
                        type="date"
                        value={promiseDate}
                        onChange={(e) => setPromiseDate(e.target.value)}
                        className="flex-1 min-w-0 h-12 rounded-xl border border-input bg-transparent px-3 text-base text-foreground"
                      />
                      <button
                        type="button"
                        onClick={savePromise}
                        disabled={savingPromise}
                        className="h-12 px-5 rounded-full bg-secondary text-foreground text-base font-medium disabled:opacity-50"
                      >
                        {savingPromise ? 'Saving' : 'Save'}
                      </button>
                    </div>
                  </div>
                )}
              </BottomSheetBody>
            </>
          )}
        </BottomSheetContent>
      </BottomSheet>

      <EditPaymentSheet payment={editingPay} onClose={() => setEditingPay(null)} />
    </div>
  );
};

export default RegisterPhoneView;
