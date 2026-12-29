import FlipCard, { BackLine, FlipHint } from '../components/FlipCard';
import { openPromise } from '../lib/collectToday';
import { Amount } from '../components/OwnerWorkspace';
import RecordPaymentModal from '../components/RecordPaymentModal';
import { useToday } from '../components/RentDates';
import { WhatsAppIcon } from '../components/ui/whatsapp-icon';
import { dueMonthsText, rentReminderLink, rentReminderText } from '../lib/rentReminder';
import { rentDate, rentSchedule } from '../lib/rentSchedule';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  MessageCircle,
  Trash2,
  UserPlus,
  Plus,
  Phone,
  IndianRupee,
  Edit2,
  ChevronRight,
  ChevronDown,
  SlidersHorizontal,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useSupabase } from '../hooks/useSupabase';
import { useTenantPhotos } from '../lib/tenantPhotos';
import { useAuth } from '../context/AuthContext';
import { apiRequest, invalidateTables } from '../lib/api';
import AddTenantModal from '../components/AddTenantModal';
import EditTenantModal from '../components/EditTenantModal';
import TenantDetailsModal from '../components/TenantDetailsModal';
import { Tenant, Payment, RoomHistoryEntry } from '../types';
import { createInvitation, generateInvitationLink } from '../lib/invitations';
import PasswordDeleteModal from '../components/PasswordDeleteModal';
import PendingBreakdownModal from '../components/PendingBreakdownModal';
import {
  canCarryStay,
  computeTenantBalanceSummary,
  formatBillingMonthShort,
  getPaymentBillingMonth,
  TenantBalanceSummary,
} from '../lib/balances';
import { toast } from '../lib/toast';
import { ListRowsSkeleton } from '@/components/ui/skeleton';

const formatMonthLabel = formatBillingMonthShort;

const Tenants: React.FC = () => {
  const { data: tenants, loading, setData: setTenants, refresh } = useSupabase<Tenant>('tenants');
  const { data: payments } = useSupabase<Payment>('payments');
  const { data: roomHistory } = useSupabase<RoomHistoryEntry>('room_history');
  // Lists come without photos; they arrive here once, after the list shows.
  const tenantPhotos = useTenantPhotos();
  const { isDemo } = useAuth();
  const today = useToday();
  const [searchParams] = useSearchParams();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);
  const [viewingTenant, setViewingTenant] = useState<Tenant | null>(null);
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('q') || '');
  useEffect(() => { setSearchTerm(searchParams.get('q') || ''); }, [searchParams]);
  const [deleteConfirm, setDeleteConfirm] = useState<{ show: boolean; tenant: Tenant | null }>({
    show: false,
    tenant: null,
  });
  const [settingsData, setSettingsData] = useState<any>(null);

  const [rentFilter, setRentFilter] = useState<'All' | 'Paid' | 'Pending' | 'Overdue' | 'Upcoming'>('All');
  const [payFor, setPayFor] = useState<Tenant | null>(null);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Notice Period' | 'Left'>('All');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [breakdownTarget, setBreakdownTarget] = useState<{
    tenant: Tenant;
    summary: TenantBalanceSummary;
  } | null>(null);


  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    payments.forEach((p) => {
      const bm = getPaymentBillingMonth(p);
      if (bm) set.add(bm);
    });
    roomHistory.forEach((h) => {
      if (h.billing_month) set.add(h.billing_month);
    });
    set.add(today.slice(0, 7));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payments, roomHistory, today]);

  const activeMonth = selectedMonth || today.slice(0, 7);

  useEffect(() => {
    if (isDemo) return;
    const fetchSettings = async () => {
      try {
        const res = await apiRequest<{ data: any }>('/admin/table?name=settings');
        if (res?.data) {
          setSettingsData(res.data);
        }
      } catch (err) {
        console.error('Error fetching settings:', err);
      }
    };
    fetchSettings();
  }, [isDemo]);

  const handleDeleteClick = (tenant: Tenant, e: React.MouseEvent) => {
    e.stopPropagation();

    if (isDemo) {
      toast('Action Restricted: You are in Demo Mode.');
      return;
    }

    if (!tenant.id) {
      toast('Error: Tenant ID is missing.');
      return;
    }

    setDeleteConfirm({ show: true, tenant });
  };

  const confirmDelete = async () => {
    const tenant = deleteConfirm.tenant;
    setDeleteConfirm({ show: false, tenant: null });

    if (!tenant || !tenant.id) return;

    try {
      await apiRequest(`/admin/tenants/${tenant.id}`, {
        method: 'DELETE',
      });
      setTenants((prev) => prev.filter((t) => t.id !== tenant.id));
      invalidateTables('tenants', 'rooms', 'payments', 'complaints', 'applications', 'room_history');
      toast.success(`${tenant.name} deleted`);
    } catch (e: any) {
      console.error('❌ Delete failed:', e);
      toast(e.message || 'Failed to delete tenant. Please check your connection or permissions.');
    }
  };

  const handleInvite = async (tenant: Tenant, e?: React.MouseEvent) => {
    e?.stopPropagation();

    if (isDemo) {
      toast('Action Restricted: You are in Demo Mode.');
      return;
    }

    if (!tenant.id) {
      toast('Error: Tenant ID is missing.');
      return;
    }

    let cleanPhone = tenant.phone ? tenant.phone.replace(/\D/g, '') : '';
    if (cleanPhone.length === 10) {
      cleanPhone = '91' + cleanPhone;
    }

    if (!tenant.email || !tenant.email.includes('@')) {
      toast('Add their email first', {
        description: 'They sign in with their email, so tap Edit Profile and add it, then invite them.',
      });
      return;
    }

    if (!cleanPhone || cleanPhone.length < 10) {
      toast("❌ Invalid phone number. Please update the tenant's phone number first.");
      return;
    }

    try {
      const invitation = await createInvitation(tenant.id, tenant.email, tenant.name);
      const inviteLink = generateInvitationLink(invitation.token);

      const pgName = settingsData?.pgName || 'AshirwadPG';
      const managerName = settingsData?.managerName || 'Property Manager';
      const managerPhone = settingsData?.managerPhone || '';

      const message =
        `Hi ${tenant.name}! 👋\n\n` +
        `Welcome to *${pgName}*!\n\n` +
        `🏠 *Your Room Details:*\n` +
        `Room Number: *${tenant.roomNumber || 'TBA'}*\n` +
        `Monthly Rent: *₹${tenant.rentAmount.toLocaleString('en-IN')}*\n\n` +
        `📱 *Setup Your Tenant Account:*\n` +
        `Click this link to activate your account:\n` +
        `${inviteLink}\n\n` +
        `⏰ This link expires in 7 days.\n\n` +
        `For any queries, contact:\n` +
        `${managerName}${managerPhone ? `\n📞 ${managerPhone}` : ''}`;

      const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer');

      toast.success('Invitation created', {
        description: "WhatsApp should open with the message. If it didn't, copy the link and send it yourself.",
        action: { label: 'Copy link', onClick: () => { void navigator.clipboard?.writeText(inviteLink); } },
      });
    } catch (error: any) {
      console.error('❌ Error creating invitation:', error);
      toast.error('Could not create the invitation', { description: error.message });
    }
  };

  const activeMonthHasSnapshot = useMemo(
    () => roomHistory.some((h) => h.billing_month === activeMonth),
    [roomHistory, activeMonth]
  );

  const getTenantMonthSummary = (t: Tenant) => {
    const summary = computeTenantBalanceSummary(t, activeMonth, payments, roomHistory);
    const monthHist = roomHistory.filter(
      (h) => h.billing_month === activeMonth && String(h.tenant_id) === String(t.id)
    );
    const notPresentInMonth =
      !canCarryStay(t, activeMonth, today.slice(0, 7), activeMonthHasSnapshot) &&
      monthHist.length === 0 &&
      summary.currentMonthPaid === 0 &&
      summary.currentMonthExpected === 0;
    const monthRoomNumber =
      monthHist.find((h) => h.event_type === 'Stay' || h.event_type === 'Moved Out')?.room_number ||
      monthHist[0]?.room_number ||
      t.roomNumber;
    // Overdue is always judged as of today, whichever month is being viewed.
    const cycle = rentSchedule(t, payments, today,
      computeTenantBalanceSummary(t, today.slice(0, 7), payments, roomHistory).allMonthItems);
    const future = activeMonth > today.slice(0, 7);
    const upcoming = summary.previousPendingTotal === 0 && summary.currentMonthBalance > 0 &&
      !!cycle && cycle.due > today && activeMonth >= today.slice(0, 7);
    const effectiveRentStatus: 'Paid' | 'Pending' | 'Overdue' | 'NotInMonth' | 'Waived' | 'Upcoming' =
      notPresentInMonth && summary.totalPending === 0
        ? 'NotInMonth'
        : summary.totalPending === 0
        ? (summary.allMonthItems.some(m => m.month === activeMonth && m.waiver) ? 'Waived' : 'Paid')
        : cycle?.overdueMonths.some((m) => m <= activeMonth)
        ? 'Overdue'
        : upcoming ? 'Upcoming' : 'Pending';

    return {
      ...summary,
      cycle,
      paidAmount: summary.currentMonthPaid,
      expectedRent: summary.currentMonthExpected,
      pendingBalance: future && summary.previousPendingTotal > 0 ? summary.previousPendingTotal : summary.totalPending,
      effectiveRentStatus,
      monthRoomNumber,
      notPresentInMonth,
    };
  };

  const tenantRows = useMemo(() => {
    return tenants.map((t) => ({
      tenant: t,
      summary: getTenantMonthSummary(t),
    }));
  }, [tenants, activeMonth, payments, roomHistory, activeMonthHasSnapshot, today]);

  // Cumulative pending hero summary (honest scope of tenants visible in the selected month's status filter)
  const heroSummary = useMemo(() => {
    const statusScoped = tenantRows.filter(({ tenant, summary }) => {
      if (statusFilter === 'All') {
        return (
          tenant.status !== 'Left' ||
          roomHistory.some((h) => h.billing_month === activeMonth && String(h.tenant_id) === String(tenant.id)) ||
          summary.pendingBalance > 0
        );
      }
      return tenant.status === statusFilter;
    });

    const unpaidRows = statusScoped.filter(({ summary }) => summary.pendingBalance > 0 && summary.effectiveRentStatus !== 'Upcoming');
    const totalRupees = unpaidRows.reduce((acc, { summary }) => acc + summary.pendingBalance, 0);
    const hasPriorDues = unpaidRows.some(({ summary }) => summary.previousPendingTotal > 0);
    const monthShort = formatMonthLabel(activeMonth);

    return {
      totalRupees,
      unpaidCount: unpaidRows.length,
      scopeLabel: hasPriorDues ? `Cumulative up to ${monthShort}` : `${monthShort} only`,
    };
  }, [tenantRows, statusFilter, roomHistory, activeMonth]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return tenantRows
      .filter(({ tenant: t, summary }) => {
        const matchesSearch =
          !q ||
          t.name.toLowerCase().includes(q) ||
          (summary.monthRoomNumber && String(summary.monthRoomNumber).toLowerCase().includes(q)) ||
          (t.roomNumber && t.roomNumber.toLowerCase().includes(q)) ||
          (t.phone && t.phone.includes(q));

        const matchesStatus =
          statusFilter === 'All'
            ? t.status !== 'Left' || (t.deposit_amount === 2000 && !t.deposit_refunded_at) ||
              roomHistory.some((h) => h.billing_month === activeMonth && String(h.tenant_id) === String(t.id)) ||
              summary.pendingBalance > 0
            : t.status === statusFilter;

        const matchesRent =
          rentFilter === 'All' || summary.effectiveRentStatus === rentFilter;

        return matchesSearch && matchesStatus && matchesRent;
      })
      .sort((a, b) => {
        const ra = parseInt(String(a.summary.monthRoomNumber || '9999'), 10);
        const rb = parseInt(String(b.summary.monthRoomNumber || '9999'), 10);
        if (!Number.isNaN(ra) && !Number.isNaN(rb) && ra !== rb) return ra - rb;
        return a.tenant.name.localeCompare(b.tenant.name);
      });
  }, [tenantRows, searchTerm, statusFilter, rentFilter, roomHistory, activeMonth]);

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Page Title & Add Action */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[30px] sm:text-4xl font-semibold tracking-tight text-foreground leading-tight">
            Tenants
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {tenants.filter(t => t.status !== 'Left').length} current · {tenants.filter(t => t.status === 'Left').length} former
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddModalOpen(true)}
          aria-label="Add tenant"
          className="size-10 sm:h-10 sm:w-auto sm:px-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center gap-1.5 shadow-sm hover:opacity-90 active:scale-95 transition-all shrink-0"
        >
          <Plus className="size-5 sm:size-4" />
          <span className="hidden sm:inline text-xs font-semibold">Add Tenant</span>
        </button>
      </div>

      {/* Prominent Total Pending Hero Card */}
      <div className="figure sage">
        <div className="flex w-full items-center justify-between gap-2">
          <span className="kicker">{statusFilter === 'All' ? 'Due incl. former' : 'Total pending'}</span>

          <label className="relative inline-flex items-center gap-1 rounded-full bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground shadow-xs border border-border/60 cursor-pointer hover:bg-card/90 transition-colors">
            <span>{formatMonthLabel(activeMonth)}</span>
            <ChevronDown className="size-3.5 text-muted-foreground" />
            <select
              aria-label="Switch rent month"
              value={activeMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            >
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMonthLabel(ym)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <strong><Amount value={heroSummary.totalRupees}/></strong>
        <p className="text-xs font-medium text-[var(--lavender-foreground)]/75">
          {heroSummary.unpaidCount} unpaid {heroSummary.unpaidCount === 1 ? 'entry' : 'entries'} · {heroSummary.scopeLabel}
        </p>
      </div>

      <FlipHint/>
      {/* Search Pill */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <input
          type="text"
          placeholder="Search by name, room or phone"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full h-11 pl-11 pr-4 rounded-full bg-card border border-border/70 text-sm text-foreground placeholder:text-muted-foreground shadow-xs focus:outline-none focus:ring-2 focus:ring-ring/30 transition-all"
        />
      </div>

      {/* Rent Status Segmented Control */}
      <div
        role="tablist"
        aria-label="Filter by rent status"
        className="grid grid-cols-[.6fr_.8fr_1.3fr_1fr_1fr] p-1 rounded-full bg-secondary/70 dark:bg-card border border-border/60"
      >
        {(['All', 'Paid', 'Upcoming', 'Pending', 'Overdue'] as const).map((filter) => {
          const active = rentFilter === filter;
          return (
            <button
              key={filter}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setRentFilter(filter)}
              className={`h-9 px-0 truncate rounded-full text-[11px] sm:text-sm font-medium transition-all ${
                active
                  ? 'bg-card dark:bg-secondary text-foreground font-semibold shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {filter}
            </button>
          );
        })}
      </div>

      {/* Directory Header + Tenant Status Control */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-foreground">
          Residents ({filteredRows.length})
        </h2>

        <select className="rounded-full border border-border bg-card px-3 h-10 text-sm" aria-label="Tenant status"
          value={statusFilter} onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}>
          <option value="All">All statuses</option>
          <option value="Active">Active</option>
          <option value="Notice Period">On notice</option>
          <option value="Left">Former</option>
        </select>
      </div>
      {/* Grouped Tenant Directory Card */}
      <div className="grid gap-2 xl:grid-cols-2 deal">
        {loading ? (
          <ListRowsSkeleton rows={7} />
        ) : filteredRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No tenants match the current filter.
          </div>
        ) : (
          filteredRows.map(({ tenant, summary }) => {
            const {
              paidAmount,
              expectedRent,
              pendingBalance,
              previousPendingTotal,
              effectiveRentStatus,
              monthRoomNumber,
              cycle,
            } = summary;

            const isPending = pendingBalance > 0;
            const isNotInMonth = effectiveRentStatus === 'NotInMonth';
            const subLine =
              tenant.status === 'Left'
                ? tenant.left_date
                  ? `Left in ${formatBillingMonthShort(tenant.left_date.slice(0, 7))}`
                  : 'Left resident'
                : isNotInMonth
                ? `Not in PG (${formatMonthLabel(activeMonth)})`
                : activeMonth > today.slice(0, 7) && previousPendingTotal > 0
                ? summary.currentMonthPaid > 0 && !summary.currentMonthBalance
                  ? formatMonthLabel(activeMonth) + ' paid · prior dues'
                  : 'Prior balance'
                : isPending && cycle
                ? `Due ${effectiveRentStatus === 'Overdue' ? 'since ' : ''}${rentDate(cycle.due).replace(/ \d{4}$/, '')}`
                : previousPendingTotal > 0
                ? 'Includes prior balance'
                : expectedRent === 0 && Number(tenant.rentAmount || 0) === 0
                ? 'Shared room rent'
                : `${formatMonthLabel(activeMonth)} rent`;

            const displayRupees = isPending
              ? pendingBalance
              : paidAmount > 0
              ? paidAmount
              : expectedRent;

            const reminder = activeMonth <= today.slice(0, 7) && isPending && effectiveRentStatus !== 'Upcoming' && rentReminderLink(tenant.phone, rentReminderText({
              name: tenant.name,
              room: String(monthRoomNumber || ''),
              amount: pendingBalance,
              months: dueMonthsText(summary, activeMonth),
              promisedDate: tenant.followup_date,
            }));
            const action = 'flex-1 h-11 rounded-full flex items-center justify-center gap-1.5 active:scale-[0.98] transition';

            const statusText = isPending
              ? effectiveRentStatus
              : isNotInMonth
              ? 'No stay'
              : effectiveRentStatus === 'Waived' ? 'Waived'
              : expectedRent === 0 && Number(tenant.rentAmount || 0) === 0
              ? 'Paid (Shared)'
              : 'Paid';
            const openDetails = () => {
              if (summary.allMonthItems.length > 0 && !isNotInMonth) {
                setBreakdownTarget({ tenant, summary });
              } else {
                setViewingTenant(tenant);
              }
            };
            const back = () => {
              const owed = summary.allMonthItems.filter(i => i.remainingDue > 0); // newest first
              const older = owed.length > 3 ? owed.slice(2) : [];
              const last = payments
                .filter(p => String(p.tenantId) === String(tenant.id) && (p.type || 'Rent') === 'Rent' && p.date)
                .reduce<Payment | null>((a, b) => (!a || b.date > a.date ? b : a), null);
              const promise = isPending ? openPromise(tenant, payments, today) : '';
              const short = (iso: string) => rentDate(iso.slice(0, 10)).replace(/ \d{4}$/, '');
              return <>
                <h3>{tenant.name} · Room {monthRoomNumber || 'N/A'}</h3>
                <div>
                  {older.length > 0 && <BackLine label={`${older.length} earlier months`} tone="amber"
                    value={`₹${older.reduce((sum, i) => sum + i.remainingDue, 0).toLocaleString('en-IN')}`}/>}
                  {(older.length ? owed.slice(0, 2) : owed).reverse().map(i => <BackLine key={i.month} tone="amber"
                    label={i.monthLabel + (i.remainingDue < i.expected ? ', left over' : ' rent')}
                    value={`₹${i.remainingDue.toLocaleString('en-IN')}`}/>)}
                  {!isPending && <BackLine label={`${formatMonthLabel(activeMonth)} rent`} value={statusText}/>}
                  <BackLine label="Last paid" value={last
                    ? `₹${Number(last.amount).toLocaleString('en-IN')} on ${short(last.date)}` : 'Nothing yet'}/>
                  {promise && <BackLine label="Promised" value={promise === today ? 'Today' : short(promise)}/>}
                </div>
                <div className="flex gap-2 mt-auto text-xs font-semibold">
                  <button type="button" className={action + ' bg-card'} onClick={openDetails}>Full account</button>
                  <button type="button" className={action + ' bg-primary text-primary-foreground'} onClick={() => setPayFor(tenant)}>
                    <IndianRupee className="size-4"/>Record</button>
                </div>
              </>;
            };

            return (
              <FlipCard key={tenant.id} name={tenant.name} className="flip-row" back={back}
                backClassName={isPending ? 'sand' : 'sage'} onOpen={openDetails}>
              <div className="bg-card border border-border rounded-2xl overflow-hidden">
              <div
                role="button" tabIndex={0}
                onKeyDown={e => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
                onClick={openDetails}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-accent/40 active:bg-accent/60 transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {tenant.photo || tenantPhotos[String(tenant.id)] ? (
                    <img
                      src={tenant.photo || tenantPhotos[String(tenant.id)]}
                      alt={tenant.name}
                      className="size-10 rounded-full object-cover border border-border shrink-0"
                    />
                  ) : (
                    <div className="size-10 rounded-full bg-[var(--lavender-soft)] text-[var(--lavender-foreground)] flex items-center justify-center font-semibold text-sm shrink-0">
                      {(tenant.name || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-base text-foreground truncate leading-snug">
                      {tenant.name}
                    </p>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      Room {monthRoomNumber || 'N/A'} · {subLine}
                    </p>
                    {tenant.deposit_amount === 2000 && !tenant.deposit_refunded_at &&
                      <p className="text-xs font-medium mt-1">{tenant.status === 'Left' ? '₹2,000 refund due' : '₹2,000 deposit held'}</p>}
                  </div>
                </div>

                {/* Desktop Quick Utilities (kept discrete) */}
                <div
                  className="hidden md:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={(e) => handleInvite(tenant, e)}
                    title="Send WhatsApp Invitation"
                    className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors"
                  >
                    <MessageCircle className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingTenant(tenant);
                    }}
                    title="Edit Tenant"
                    className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors"
                  >
                    <Edit2 className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteClick(tenant, e)}
                    title="Delete Tenant"
                    className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>

                {/* Right-Aligned Balance & Status */}
                <div className="flex items-center gap-2 shrink-0 text-right">
                  <div>
                    <p className="text-base sm:text-[17px] font-semibold tabular-nums text-foreground leading-tight whitespace-nowrap">
                      {isNotInMonth ? '—' : `₹${displayRupees.toLocaleString('en-IN')}`}
                    </p>
                    <p
                      className={`text-xs font-semibold mt-0.5 whitespace-nowrap ${
                        effectiveRentStatus === 'Upcoming'
                          ? 'text-muted-foreground'
                          : effectiveRentStatus === 'Overdue'
                          ? 'text-destructive'
                          : isPending
                          ? 'text-amber-700 dark:text-amber-400'
                          : isNotInMonth
                          ? 'text-muted-foreground'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {statusText}
                    </p>
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground/50 shrink-0" />
                </div>
              </div>
                <div className="flex gap-2 px-4 pb-3 md:hidden text-xs font-semibold">
                  {tenant.phone && <a className={action + ' bg-secondary'} href={'tel:' + tenant.phone}><Phone className="size-4"/>Call</a>}
                  {reminder && <a className={action + ' bg-[var(--lavender)] text-[var(--lavender-foreground)]'} href={reminder}
                    target="_blank" rel="noopener noreferrer"><WhatsAppIcon className="size-4"/>Remind</a>}
                  <button type="button" className={action + ' bg-primary text-primary-foreground'} onClick={() => setPayFor(tenant)}>
                    <IndianRupee className="size-4"/>Record</button>
                </div>
              </div>
              </FlipCard>
            );
          })
        )}
      </div>

      <RecordPaymentModal isOpen={!!payFor} onClose={() => setPayFor(null)} preselectedTenant={payFor} defaultMonth={activeMonth}/>
      {/* Password Protected Delete Confirmation Modal */}
      <PasswordDeleteModal
        open={deleteConfirm.show}
        onOpenChange={(open) => setDeleteConfirm((prev) => ({ ...prev, show: open }))}
        title={`Delete Tenant: ${deleteConfirm.tenant?.name || ''}`}
        description="Permanently delete this tenant, their receipts, complaints, and invitations. Enter admin security code to confirm."
        itemDetails={
          deleteConfirm.tenant ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">{deleteConfirm.tenant.name}</span>
                <span className="font-mono text-muted-foreground">
                  Room #{deleteConfirm.tenant.roomNumber || 'N/A'}
                </span>
              </div>
              <p className="text-xs text-destructive">
                Room #{deleteConfirm.tenant.roomNumber} occupancy will automatically decrease by 1.
              </p>
            </div>
          ) : undefined
        }
        onConfirm={confirmDelete}
      />

      {/* Modals & Sheets */}
      <AddTenantModal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} />

      <EditTenantModal
        isOpen={!!editingTenant}
        onClose={() => setEditingTenant(null)}
        tenant={editingTenant}
        onUpdate={() => refresh()}
      />

      <TenantDetailsModal
        ledger={{ month: activeMonth, payments, moves: roomHistory }}
        isOpen={!!viewingTenant}
        onClose={() => setViewingTenant(null)}
        tenant={viewingTenant}
        onEdit={(t) => {
          setViewingTenant(null);
          setEditingTenant(t);
        }}
        onInvite={(t) => handleInvite(t)}
      />

      <PendingBreakdownModal
        key={breakdownTarget?.tenant.id ?? 'closed'}
        isOpen={!!breakdownTarget}
        onClose={() => setBreakdownTarget(null)}
        tenant={breakdownTarget?.tenant || null}
        selectedMonth={activeMonth}
        summary={breakdownTarget?.summary || null}
        onOpenProfile={(t) => setViewingTenant(t)}
      />
    </div>
  );
};

export default Tenants;
