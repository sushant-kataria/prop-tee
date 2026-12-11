import React, { useMemo, useState, useEffect } from 'react';
import {
  BookOpen, Calendar, Search, IndianRupee, CheckCircle2, AlertCircle,
  Loader2, BedDouble, Phone, Filter, Plus,
  Clock,
} from 'lucide-react';
import { useSupabase } from '../hooks/useSupabase';
import { Room, Tenant, Payment, RoomHistoryEntry } from '../types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import TenantDetailsModal from '../components/TenantDetailsModal';
import { RoomDetailsModal } from '../components/RoomDetailsModal';
import PendingBreakdownModal from '../components/PendingBreakdownModal';
import RecordPaymentModal from '../components/RecordPaymentModal';
import {
  computeTenantBalanceSummary,
  formatBillingMonthShort,
  getPaymentBillingMonth,
  TenantBalanceSummary,
} from '../lib/balances';
import { cycleLabel, shortDate } from '../lib/billing';
import { PageSkeleton } from '@/components/ui/skeleton';
import RegisterPhoneView from '../components/RegisterPhoneView';

export interface RegisterRow {
  key: string;
  room: Room;
  roomNum: string;
  tenant: Tenant | null;
  tenantName: string;
  phone: string;
  dates: string[];
  paidAmount: number;
  expectedRent: number;
  balance: number;
  currentMonthBalance: number;
  previousPendingTotal: number;
  balanceSummary: TenantBalanceSummary | null;
  /** This month's rent falls due later (the tenant's joining day): YYYY-MM-DD, else ''. */
  upcomingDueDate?: string;
  installments: number[];
  modes: string[];
  notes: string[];
  rowKind: 'tenant' | 'full_double_spacer' | 'vacant' | 'transferred';
  isLeftTenant: boolean;
  transferLabel?: string;
}

const formatMonthLabel = formatBillingMonthShort;

const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const formatMonthLong = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};

const formatShortDate = (isoDate: string) => {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate;
  const [, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}`;
};

const formatRegisterMode = (method: string) => {
  const m = (method || '').trim();
  if (!m) return '—';
  if (m === 'UPI (YES BANK)') return 'YB';
  if (m === 'UPI (SBI)') return 'SBI';
  return m;
};

const MonthRegister: React.FC = () => {
  const { data: rooms, loading: l1 } = useSupabase<Room>('rooms');
  const { data: tenants, loading: l2 } = useSupabase<Tenant>('tenants');
  const { data: payments, loading: l3 } = useSupabase<Payment>('payments');
  const { data: roomHistory, loading: l4 } = useSupabase<RoomHistoryEntry>('room_history');
  const [breakdownTarget, setBreakdownTarget] = useState<{ tenant: Tenant; summary: TenantBalanceSummary } | null>(null);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    payments.forEach((p) => {
      const bm = getPaymentBillingMonth(p);
      if (bm) set.add(bm);
    });
    roomHistory.forEach((h) => {
      if (h.billing_month) set.add(h.billing_month);
    });
    set.add(new Date().toISOString().slice(0, 7));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payments, roomHistory]);

  const latestPaidMonth = useMemo(() => {
    const paidMonths = new Set<string>();
    payments.forEach((p) => {
      const bm = getPaymentBillingMonth(p);
      if (bm) paidMonths.add(bm);
    });
    const sorted = Array.from(paidMonths).sort((a, b) => b.localeCompare(a));
    return sorted[0] || new Date().toISOString().slice(0, 7);
  }, [payments]);

  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Paid' | 'Pending' | 'Vacant' | 'Cash' | 'YB' | 'SBI'>('All');
  const [viewingTenant, setViewingTenant] = useState<Tenant | null>(null);
  const [viewingRoom, setViewingRoom] = useState<Room | null>(null);
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [recordFor, setRecordFor] = useState<Tenant | null>(null);

  useEffect(() => {
    if (!selectedMonth && latestPaidMonth) {
      setSelectedMonth(latestPaidMonth);
    }
  }, [latestPaidMonth, selectedMonth]);

  const activeMonth = selectedMonth || latestPaidMonth || new Date().toISOString().slice(0, 7);
  const loading = l1 || l2 || l3 || l4;

  const monthPayments = useMemo(
    () => payments.filter((p) => getPaymentBillingMonth(p) === activeMonth),
    [payments, activeMonth]
  );

  const registerRows = useMemo<RegisterRow[]>(() => {
    const sortedRooms = [...rooms].sort((a, b) => {
      const na = parseInt(String(a.number || '0'), 10);
      const nb = parseInt(String(b.number || '0'), 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
      return String(a.number || '').localeCompare(String(b.number || ''));
    });

    const monthHist = roomHistory.filter(
      (h) =>
        h.billing_month === activeMonth &&
        (h.event_type === 'Stay' || h.event_type === 'Moved Out' || h.event_type === 'Transferred')
    );
    const hasSnapshotForMonth = monthHist.length > 0;

    const rows: RegisterRow[] = [];

    sortedRooms.forEach((room) => {
      const roomNum = String(room.number || (room as any).room_number || '').trim();
      const cap =
        Number(room.capacity) ||
        (room.type?.toLowerCase().includes('double')
          ? 2
          : room.type?.toLowerCase().includes('triple')
          ? 3
          : 1);

      const roomPays = monthPayments.filter(
        (p) => String(p.room_number || '').trim() === roomNum
      );

      interface OccupantSeed {
        tenant: Tenant | null;
        name: string;
        phone: string;
        expectedRent: number;
        isLeft: boolean;
        isTransferred: boolean;
        transferLabel?: string;
        histNotes?: string;
      }

      const seeds: OccupantSeed[] = [];
      const seenTenantIds = new Set<string>();

      if (hasSnapshotForMonth) {
        const roomHistEntries = monthHist.filter((h) => {
          if (String(h.room_number) === roomNum) return true;
          return false;
        });

        // Sort Stay & Moved Out first, then Transferred entries that paid under this room
        roomHistEntries.forEach((h) => {
          const tidKey = h.tenant_id ? String(h.tenant_id) : `name:${h.tenant_name.toLowerCase()}`;
          if (seenTenantIds.has(tidKey)) return;
          const matchedTenant =
            tenants.find((t) => h.tenant_id && String(t.id) === String(h.tenant_id)) || null;

          // If a tenant has a Transferred entry from this room AND did not pay under this room (e.g. Pawan 139 -> 117),
          // still show them as a struck/transferred line if this room became vacant, or skip duplicate active
          const paidInThisRoom = matchedTenant
            ? roomPays.some((p) => String(p.tenantId) === String(matchedTenant.id))
            : false;

          if (h.event_type === 'Transferred' && !paidInThisRoom) {
            // Show subtle transfer reference on empty room (e.g. Room 139: Pawan -> 117)
            seeds.push({
              tenant: matchedTenant,
              name: h.tenant_name,
              phone: h.tenant_phone || matchedTenant?.phone || '',
              expectedRent: 0,
              isLeft: false,
              isTransferred: true,
              transferLabel: h.to_room ? `Shifted to Room ${h.to_room}` : 'Transferred',
              histNotes: h.notes || undefined,
            });
            seenTenantIds.add(tidKey);
            return;
          }

          seenTenantIds.add(tidKey);
          seeds.push({
            tenant: matchedTenant,
            name: matchedTenant?.name || h.tenant_name,
            phone: matchedTenant?.phone || h.tenant_phone || '',
            expectedRent: Number(h.monthly_rent ?? matchedTenant?.rentAmount ?? room.price ?? 0),
            isLeft: h.event_type === 'Moved Out' || matchedTenant?.status === 'Left',
            isTransferred: h.event_type === 'Transferred',
            transferLabel:
              h.event_type === 'Transferred' && h.to_room
                ? `Paid under ${roomNum} → Moved to ${h.to_room}`
                : undefined,
            histNotes: h.notes || undefined,
          });
        });
      } else {
        const roomActiveTenants = tenants.filter(
          (t) => String(t.roomNumber || '').trim() === roomNum && t.status !== 'Left'
        );
        roomActiveTenants.forEach((t) => {
          seenTenantIds.add(String(t.id));
          seeds.push({
            tenant: t,
            name: t.name,
            phone: t.phone || '',
            expectedRent: Number(t.rentAmount || room.price || 0),
            isLeft: false,
            isTransferred: false,
          });
        });
      }

      // Safety net: ensure any payment logged to this room in this month appears even if not in room_history
      roomPays.forEach((p) => {
        const tidKey = String(p.tenantId);
        if (!seenTenantIds.has(tidKey)) {
          const t = tenants.find((item) => String(item.id) === tidKey) || null;
          seenTenantIds.add(tidKey);
          seeds.push({
            tenant: t,
            name: t?.name || p.tenantName,
            phone: t?.phone || '',
            expectedRent: Number(t?.rentAmount || p.amount || room.price || 0),
            isLeft: t?.status === 'Left',
            isTransferred: false,
          });
        }
      });

      const nonTransferSeeds = seeds.filter((s) => !s.isTransferred || roomPays.some((p) => String(p.tenantId) === String(s.tenant?.id)));

      seeds.forEach((seed, idx) => {
        const tPays = seed.tenant
          ? monthPayments.filter(
              (p) =>
                String(p.tenantId) === String(seed.tenant!.id) &&
                (!p.room_number || String(p.room_number).trim() === roomNum || !hasSnapshotForMonth)
            )
          : [];

        const paidAmount = tPays.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const dates = tPays.map((p) => formatShortDate(p.date)).filter(Boolean);
        const installments = tPays.map((p) => Number(p.amount) || 0).filter((n) => n > 0);
        const modes = Array.from(new Set(tPays.map((p) => formatRegisterMode(p.method)).filter(Boolean)));
        const expectedRent = seed.isTransferred && paidAmount === 0 ? 0 : seed.expectedRent;
        const notesList = [
          ...tPays.map((p) => p.notes).filter((n): n is string => Boolean(n && n.trim())),
          ...(seed.transferLabel ? [seed.transferLabel] : []),
          ...((tPays.length === 0 || expectedRent === 0 || seed.isLeft) && seed.histNotes
            ? [seed.histNotes]
            : []),
        ];
        const summary =
          seed.tenant && !(seed.isTransferred && paidAmount === 0)
            ? computeTenantBalanceSummary(seed.tenant, activeMonth, payments, roomHistory)
            : null;
        const currentMonthBalance = summary
          ? summary.currentMonthBalance
          : Math.max(0, expectedRent - paidAmount);
        const previousPendingTotal = summary ? summary.previousPendingTotal : 0;
        const balance = summary ? summary.totalPending : currentMonthBalance;

        rows.push({
          key: `${roomNum}-${seed.tenant?.id ?? seed.name}-${idx}`,
          room,
          roomNum,
          tenant: seed.tenant,
          tenantName: seed.name,
          phone: seed.phone,
          dates,
          paidAmount,
          expectedRent,
          balance,
          currentMonthBalance,
          previousPendingTotal,
          balanceSummary: summary,
          upcomingDueDate:
            summary && summary.currentNotDueYet && summary.currentUpcoming > 0 ? summary.currentDueDate : '',
          installments,
          modes,
          notes: Array.from(new Set(notesList)),
          rowKind: seed.isTransferred && paidAmount === 0 ? 'transferred' : 'tenant',
          isLeftTenant: seed.isLeft,
          transferLabel: seed.transferLabel,
        });
      });

      // Add empty/full-room spacer rows to match physical register layout
      const occupiedCount = nonTransferSeeds.length;
      const isFullDoubleByOne =
        cap === 2 &&
        occupiedCount === 1 &&
        (room.status === 'Occupied' || nonTransferSeeds[0]?.expectedRent >= 7500);

      if (isFullDoubleByOne) {
        rows.push({
          key: `${roomNum}-full-double`,
          room,
          roomNum,
          tenant: null,
          tenantName: '—',
          phone: '—',
          dates: [],
          paidAmount: 0,
          expectedRent: 0,
          balance: 0,
          currentMonthBalance: 0,
          previousPendingTotal: 0,
          balanceSummary: null,
          installments: [],
          modes: [],
          notes: ['Double room occupied by single tenant (No vacant bed)'],
          rowKind: 'full_double_spacer',
          isLeftTenant: false,
        });
      } else if (occupiedCount === 0) {
        for (let b = 0; b < cap; b++) {
          rows.push({
            key: `${roomNum}-vacant-${b}`,
            room,
            roomNum,
            tenant: null,
            tenantName: 'Vacant',
            phone: '',
            dates: [],
            paidAmount: 0,
            expectedRent: Number(room.price || 0),
            balance: 0,
            currentMonthBalance: 0,
            previousPendingTotal: 0,
            balanceSummary: null,
            installments: [],
            modes: [],
            notes: [],
            rowKind: 'vacant',
            isLeftTenant: false,
          });
        }
      } else if (occupiedCount < cap) {
        const remaining = cap - occupiedCount;
        for (let b = 0; b < remaining; b++) {
          rows.push({
            key: `${roomNum}-open-${b}`,
            room,
            roomNum,
            tenant: null,
            tenantName: 'Vacant Bed',
            phone: '',
            dates: [],
            paidAmount: 0,
            expectedRent: Number(room.price || 0),
            balance: 0,
            currentMonthBalance: 0,
            previousPendingTotal: 0,
            balanceSummary: null,
            installments: [],
            modes: [],
            notes: [],
            rowKind: 'vacant',
            isLeftTenant: false,
          });
        }
      }
    });

    return rows;
  }, [rooms, tenants, monthPayments, roomHistory, activeMonth]);

  const unpaidSharedRooms = useMemo(() => {
    const set = new Set<string>();
    registerRows.forEach((r) => {
      if (r.rowKind === 'tenant' && r.expectedRent > 0 && r.balance > 0) {
        set.add(r.roomNum);
      }
    });
    return set;
  }, [registerRows]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registerRows.filter((row) => {
      const matchesSearch =
        !q ||
        row.roomNum.toLowerCase().includes(q) ||
        row.tenantName.toLowerCase().includes(q) ||
        row.phone.toLowerCase().includes(q) ||
        row.modes.some((m) => m.toLowerCase().includes(q)) ||
        row.notes.some((n) => n.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      switch (statusFilter) {
        case 'Paid':
          return (
            row.rowKind === 'tenant' &&
            row.balance === 0 &&
            !row.upcomingDueDate &&
            (row.paidAmount > 0 || (row.expectedRent === 0 && !unpaidSharedRooms.has(row.roomNum)))
          );
        case 'Pending':
          return (
            row.rowKind === 'tenant' &&
            (row.balance > 0 || (row.expectedRent === 0 && unpaidSharedRooms.has(row.roomNum)))
          );
        case 'Vacant':
          return row.rowKind === 'vacant';
        case 'Cash':
          return row.modes.includes('Cash');
        case 'YB':
          return row.modes.includes('YB');
        case 'SBI':
          return row.modes.includes('SBI');
        default:
          return true;
      }
    });
  }, [registerRows, searchTerm, statusFilter]);

  const monthStats = useMemo(() => {
    const totalPaid = monthPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const cash = monthPayments
      .filter((p) => p.method === 'Cash')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const yb = monthPayments
      .filter((p) => p.method === 'UPI (YES BANK)')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const sbi = monthPayments
      .filter((p) => p.method === 'UPI (SBI)')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const otherUpi = totalPaid - cash - yb - sbi;
    const totalPending = registerRows
      .filter((r) => r.rowKind === 'tenant')
      .reduce((s, r) => s + r.balance, 0);
    const pendingCount = registerRows.filter((r) => r.rowKind === 'tenant' && r.balance > 0).length;

    return { totalPaid, cash, yb, sbi, otherUpi, totalPending, pendingCount };
  }, [monthPayments, registerRows]);

  if (loading) {
    return (
      <PageSkeleton cards={0} rows={8} />
    );
  }

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 pb-28 md:pb-12">
      {/* Phone layout: one row per room, tap for details */}
      <div className="md:hidden">
        <RegisterPhoneView
          monthTitle={formatMonthLong(activeMonth)}
          onPrevMonth={() => setSelectedMonth(shiftMonth(activeMonth, -1))}
          onNextMonth={() => setSelectedMonth(shiftMonth(activeMonth, 1))}
          canGoNext={activeMonth < new Date().toISOString().slice(0, 7)}
          stats={monthStats}
          rows={filteredRows}
          unpaidSharedRooms={unpaidSharedRooms}
          monthPayments={monthPayments}
          searchTerm={searchTerm}
          onSearch={setSearchTerm}
          filter={statusFilter}
          onFilter={setStatusFilter}
          onRecordPayment={(t) => {
            setRecordFor(t);
            setIsRecordPaymentOpen(true);
          }}
          onOpenTenant={(t) => setViewingTenant(t)}
          onOpenRoom={(r) => setViewingRoom(r)}
        />
      </div>

      {/* Computer layout: the notebook-style table */}
      <div className="hidden md:block space-y-5">
      {/* Header & Month Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground flex items-center gap-2">
            <BookOpen className="size-5 text-primary" />
            Month Register — {formatMonthLabel(activeMonth)}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Room-by-room rent register mirroring your monthly log book. Switch month anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Month Tabs */}
          <div className="flex items-center gap-1 p-1 bg-secondary/40 rounded-lg border border-border">
            {availableMonths.map((ym) => (
              <button
                key={ym}
                type="button"
                onClick={() => setSelectedMonth(ym)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  activeMonth === ym
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                }`}
              >
                {formatMonthLabel(ym)}
              </button>
            ))}
          </div>

          {/* Arbitrary Month Picker */}
          <label className="relative inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-border bg-card text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer">
            <Calendar className="size-3.5" />
            <span>Pick Month</span>
            <input
              type="month"
              value={activeMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>

          <Button
            size="sm"
            onClick={() => setIsRecordPaymentOpen(true)}
            className="h-8 text-xs gap-1.5"
          >
            <Plus className="size-3.5" /> Add Payment
          </Button>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-card border border-border shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground">
            Collected ({formatMonthLabel(activeMonth)})
          </p>
          <p className="text-lg sm:text-xl font-semibold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
            ₹{monthStats.totalPaid.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {monthPayments.length} payment entries
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-card border border-border shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground">
            Pending Balance
          </p>
          <p className="text-lg sm:text-xl font-semibold font-mono text-amber-600 dark:text-amber-400 mt-1">
            ₹{monthStats.totalPending.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {monthStats.pendingCount} resident{monthStats.pendingCount === 1 ? '' : 's'} with balance
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-card border border-border shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground">
            UPI Transfers (YB / SBI)
          </p>
          <p className="text-lg sm:text-xl font-semibold font-mono text-foreground mt-1">
            ₹{(monthStats.yb + monthStats.sbi + monthStats.otherUpi).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            YB: ₹{monthStats.yb.toLocaleString()} • SBI: ₹{monthStats.sbi.toLocaleString()}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-card border border-border shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground">
            Cash Collected
          </p>
          <p className="text-lg sm:text-xl font-semibold font-mono text-foreground mt-1">
            ₹{monthStats.cash.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {rooms.length} Rooms Registered
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
        <div className="p-3.5 border-b border-border bg-secondary/20 flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              placeholder="Search Room No, Name, Mobile, Mode..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 h-8 text-xs bg-background"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="size-3.5 text-muted-foreground mr-1 hidden sm:inline" />
            {(['All', 'Paid', 'Pending', 'Cash', 'YB', 'SBI', 'Vacant'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors border ${
                  statusFilter === f
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Register Table (mirrors physical notebook columns) */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-secondary/50 text-muted-foreground font-semibold border-b border-border text-xs">
              <tr>
                <th className="px-3 py-2.5">Room No.</th>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">M. No.</th>
                <th className="px-3 py-2.5 text-right">Rent Paid</th>
                <th className="px-3 py-2.5">Mode</th>
                <th className="px-3 py-2.5 text-right">Balance / Sign</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    No entries match the current filter for {formatMonthLabel(activeMonth)}.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isSpacer = row.rowKind === 'full_double_spacer';
                  const isVacant = row.rowKind === 'vacant';
                  const isTransferInfo = row.rowKind === 'transferred';

                  return (
                    <tr
                      key={row.key}
                      className={`transition-colors ${
                        isSpacer
                          ? 'bg-muted/20 text-muted-foreground'
                          : isVacant
                          ? 'bg-emerald-500/5 hover:bg-emerald-500/10'
                          : row.balance > 0
                          ? 'bg-amber-500/5 hover:bg-amber-500/10'
                          : 'hover:bg-muted/40'
                      }`}
                    >
                      {/* Room No */}
                      <td className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setViewingRoom(row.room)}
                          className="inline-flex items-center gap-1.5 hover:text-primary hover:underline"
                          title={`Open Room ${row.roomNum} History`}
                        >
                          <span>{row.roomNum}</span>
                          <span className="text-xs font-sans font-normal text-muted-foreground px-1 rounded bg-secondary">
                            {row.room.type?.[0] || 'S'}
                          </span>
                        </button>
                      </td>

                      {/* Date */}
                      <td className="px-3 py-2.5 font-mono text-muted-foreground whitespace-nowrap">
                        {isSpacer || isVacant || isTransferInfo
                          ? '—'
                          : row.dates.length > 0
                          ? row.dates.join(', ')
                          : '—'}
                      </td>

                      {/* Name */}
                      <td className="px-3 py-2.5">
                        {row.tenant ? (
                          <button
                            type="button"
                            onClick={() => setViewingTenant(row.tenant)}
                            className={`font-semibold text-left hover:underline ${
                              isTransferInfo
                                ? 'line-through text-muted-foreground'
                                : 'text-foreground'
                            }`}
                          >
                            {row.tenantName}
                          </button>
                        ) : (
                          <span
                            className={
                              isVacant
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-muted-foreground'
                            }
                          >
                            {row.tenantName}
                          </span>
                        )}
                        {row.isLeftTenant && (
                          <Badge variant="outline" className="ml-1.5 text-xs h-4 px-1">
                            Left
                          </Badge>
                        )}
                        {row.balance > 0 && row.tenant?.followup_label && (
                          <Badge
                            variant="secondary"
                            className="ml-1.5 text-xs h-4 px-1.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                          >
                            Call: {row.tenant.followup_label}
                          </Badge>
                        )}
                        {row.notes.length > 0 && !isSpacer && (
                          <p className="text-xs text-muted-foreground italic mt-0.5 max-w-xs truncate">
                            {row.notes.join(' • ')}
                          </p>
                        )}
                      </td>

                      {/* Mobile Number */}
                      <td className="px-3 py-2.5 font-mono text-muted-foreground whitespace-nowrap">
                        {row.phone && row.phone !== '—' ? (
                          <a
                            href={`tel:${row.phone}`}
                            className="inline-flex items-center gap-1 hover:text-primary"
                          >
                            <Phone className="size-3 text-muted-foreground/70" />
                            {row.phone}
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>

                      {/* Rent Paid */}
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                        {isSpacer || isVacant || isTransferInfo ? (
                          <span className="text-muted-foreground">—</span>
                        ) : row.paidAmount > 0 ? (
                          <div>
                            <span className="font-semibold text-foreground">
                              ₹{row.paidAmount.toLocaleString()}
                            </span>
                            {row.installments.length > 1 && (
                              <div className="text-xs text-muted-foreground">
                                ({row.installments.map((n) => n.toLocaleString()).join(' + ')})
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>

                      {/* Mode */}
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {isSpacer || isVacant || isTransferInfo || row.modes.length === 0 ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {row.modes.map((m) => (
                              <Badge
                                key={m}
                                variant={m === 'Cash' ? 'outline' : 'secondary'}
                                className="text-xs font-mono h-5 px-1.5"
                              >
                                {m}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Balance / Sign */}
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {isSpacer ? (
                          <span className="text-xs text-muted-foreground italic">
                            Full Room (Single Occupant)
                          </span>
                        ) : isVacant ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                            <BedDouble className="size-3" /> Available
                          </span>
                        ) : isTransferInfo ? (
                          <span className="text-xs text-muted-foreground italic">
                            {row.transferLabel}
                          </span>
                        ) : row.balance > 0 ? (
                          row.tenant && row.balanceSummary ? (
                            <button
                              type="button"
                              onClick={() => setBreakdownTarget({ tenant: row.tenant!, summary: row.balanceSummary! })}
                              className="inline-flex flex-col items-end group text-right"
                              title="Click to inspect monthly balance breakdown"
                            >
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-600 dark:text-amber-400 underline decoration-dotted underline-offset-2 group-hover:text-amber-500">
                                <AlertCircle className="size-3" />
                                ₹{row.balance.toLocaleString()} Bal. ▾
                              </span>
                              <span className="text-xs text-muted-foreground font-mono">
                                {row.previousPendingTotal > 0 && row.currentMonthBalance > 0
                                  ? `₹${row.currentMonthBalance.toLocaleString()} mo + ₹${row.previousPendingTotal.toLocaleString()} prev`
                                  : row.previousPendingTotal > 0
                                  ? `Prev month due`
                                  : `of ₹${row.expectedRent.toLocaleString()}`}
                              </span>
                            </button>
                          ) : (
                            <div className="inline-flex flex-col items-end">
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-600 dark:text-amber-400">
                                <AlertCircle className="size-3" />
                                ₹{row.balance.toLocaleString()} Bal.
                              </span>
                              <span className="text-xs text-muted-foreground font-mono">
                                of ₹{row.expectedRent.toLocaleString()}
                              </span>
                            </div>
                          )
                        ) : row.upcomingDueDate ? (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground"
                            title={row.tenant ? cycleLabel(row.tenant, activeMonth) : undefined}
                          >
                            <Clock className="size-3" /> Due {shortDate(row.upcomingDueDate)}
                          </span>
                        ) : row.expectedRent === 0 && row.paidAmount === 0 && unpaidSharedRooms.has(row.roomNum) ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                            <AlertCircle className="size-3" /> Pending (Shared)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="size-3" />{' '}
                            {row.expectedRent === 0 && row.paidAmount === 0 ? 'Paid (Shared)' : 'Paid'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      </div>

      {/* Detail Modals */}
      <TenantDetailsModal
        isOpen={!!viewingTenant}
        onClose={() => setViewingTenant(null)}
        tenant={viewingTenant}
      />

      <RoomDetailsModal
        isOpen={!!viewingRoom}
        onClose={() => setViewingRoom(null)}
        room={viewingRoom}
        tenants={tenants}
        onSelectTenant={(t) => {
          setViewingRoom(null);
          setViewingTenant(t);
        }}
      />

      <PendingBreakdownModal
        isOpen={!!breakdownTarget}
        onClose={() => setBreakdownTarget(null)}
        tenant={breakdownTarget?.tenant || null}
        selectedMonth={activeMonth}
        summary={breakdownTarget?.summary || null}
        onOpenProfile={(t) => setViewingTenant(t)}
      />

      <RecordPaymentModal
        isOpen={isRecordPaymentOpen}
        onClose={() => {
          setIsRecordPaymentOpen(false);
          setRecordFor(null);
        }}
        preselectedTenant={recordFor}
        tenantsList={tenants}
        defaultMonth={activeMonth}
      />
    </div>
  );
};

export default MonthRegister;
