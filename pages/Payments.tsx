import { Breakdown, rupees } from '../components/OwnerInsights';
import React, { useState, useMemo } from 'react';
import { useSupabase } from '../hooks/useSupabase';
import { useAuth } from '../context/AuthContext';
import { Payment, Tenant } from '../types';
import {
  CreditCard,
  Trash2,
  Search,
  Plus,
  ArrowRight,
  Calendar,
  Pencil,
} from 'lucide-react';
import { apiRequest, invalidateTables } from '../lib/api';
import EditPaymentSheet from '../components/EditPaymentSheet';
import RecordPaymentModal from '../components/RecordPaymentModal';
import { toast } from '../lib/toast';

const formatBillingMonthLabel = (ym?: string | null) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return null;
  const [y, m] = ym.split('-');
  const d = new Date(Number(y), Number(m) - 1, 1);
  return d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
};

const formatBillingMonthShortOnly = (ym?: string | null) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return null;
  const [y, m] = ym.split('-');
  const d = new Date(Number(y), Number(m) - 1, 1);
  return d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
};

const formatPaymentDateHeading = (isoDate?: string | null) => {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) {
    return (isoDate || 'UNKNOWN DATE').toUpperCase();
  }
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDate();
  const month = dt.toLocaleString('en-US', { month: 'long' }).toUpperCase();
  const year = dt.getFullYear();
  return `${day} ${month} ${year}`;
};

const Payments: React.FC = () => {
  const { data: payments, setData: setPayments } = useSupabase<Payment>('payments');
  const { data: tenants } = useSupabase<Tenant>('tenants');
  const { isDemo } = useAuth();
  const [editing, setEditing] = useState<{ payment: Payment; remove: boolean } | null>(null);
  const [billingMonthFilter, setBillingMonthFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [isRecordOpen, setIsRecordOpen] = useState(false);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    payments.forEach((p) => {
      const m = p.billing_month || (p.date ? p.date.substring(0, 7) : '');
      if (m) months.add(m);
    });
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [payments]);

  const getTenantRoom = (payment: Payment) => {
    if (payment.room_number) return payment.room_number;
    const tenant = tenants.find(
      (t) =>
        String(t.id) === String(payment.tenantId) ||
        (payment.tenantName && t.name?.toLowerCase() === payment.tenantName.toLowerCase())
    );
    return tenant?.roomNumber || (tenant as any)?.room_number || null;
  };

  const sortedPayments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...payments]
      .filter((p) => {
        const bm = p.billing_month || (p.date ? p.date.substring(0, 7) : '');
        const matchesMonth = billingMonthFilter === 'All' || bm === billingMonthFilter;
        const room = getTenantRoom(p);
        const matchesSearch =
          !q ||
          (p.tenantName || '').toLowerCase().includes(q) ||
          String(room || '').toLowerCase().includes(q) ||
          (p.method || '').toLowerCase().includes(q) ||
          (p.notes || '').toLowerCase().includes(q);
        return matchesMonth && matchesSearch;
      })
      .sort((a, b) => {
        const cmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (cmp !== 0) return cmp;
        return Number(b.id || 0) - Number(a.id || 0);
      });
  }, [payments, billingMonthFilter, searchTerm, tenants]);

  // Group filtered payments by exact payment date
  const groupedByDate = useMemo(() => {
    const groups: Array<{ dateKey: string; label: string; items: Payment[] }> = [];
    const map = new Map<string, Payment[]>();
    sortedPayments.forEach((p) => {
      const key = (p.date || '').slice(0, 10) || 'unknown';
      const arr = map.get(key) || [];
      arr.push(p);
      map.set(key, arr);
    });
    map.forEach((items, dateKey) => {
      groups.push({
        dateKey,
        label: formatPaymentDateHeading(dateKey),
        items,
      });
    });
    return groups;
  }, [sortedPayments]);

  const daily = groupedByDate.slice(0, 7).reverse().map(group => ({
    ...group,
    amount: group.items.reduce((sum, item) => sum + Number(item.amount || 0), 0),
  }));
  const peak = Math.max(1, ...daily.map(day => day.amount));
  const totalCollected = sortedPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const openPayment = (payment: Payment, remove = false) => {
    if (isDemo) {
      toast('Action Restricted: You are in Demo Mode. Cannot change real data.');
      return;
    }
    if (!payment.id) {
      toast('Error: Missing Record ID');
      return;
    }
    setEditing({ payment, remove });
  };

  const handleChanged = ({ updated, deletedId }: { updated?: Payment; deletedId?: Payment['id'] }) => {
    if (deletedId !== undefined) {
      setPayments((prev) => prev.filter((p) => String(p.id) !== String(deletedId)));
    } else if (updated) {
      setPayments((prev) => prev.map((p) => (String(p.id) === String(updated.id) ? { ...p, ...updated } : p)));
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Page Title */}
      <div>
        <h1 className="text-[30px] sm:text-4xl font-semibold tracking-tight text-foreground leading-tight">
          Payments
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
          Transactions and receipts.
        </p>
      </div>

      <div className="money-panel">
        <p className="text-xs font-semibold text-white/70">
          {searchTerm.trim() ? 'MATCHING PAYMENTS' : 'TOTAL RECORDED'}
        </p>

        <p className="text-[clamp(2.25rem,11.3vw,3.125rem)] font-semibold tracking-tight leading-none tabular-nums text-white mt-2">
          ₹{totalCollected.toLocaleString('en-IN')}
        </p>

        <p className="text-xs font-medium text-white/75 mt-2">
          {sortedPayments.length} {sortedPayments.length === 1 ? 'transaction' : 'transactions'}
          {billingMonthFilter !== 'All'
            ? ` · ${formatBillingMonthLabel(billingMonthFilter) || billingMonthFilter}`
            : ''}
        </p>

        <button
          type="button"
          onClick={() => setIsRecordOpen(true)}
          className="mt-5 w-full h-12 px-5 rounded-full bg-white hover:bg-white/95 active:scale-[0.99] text-[#14151A] font-semibold text-sm flex items-center justify-between shadow-sm transition-all"
        >
          <Plus className="size-4 shrink-0" />
          <span>Record payment</span>
          <ArrowRight className="size-4 shrink-0" />
        </button>
      </div>

      <Breakdown label="By payment method" entries={sortedPayments.map(p => [p.method || 'Other', p.amount])}/>
      {/* Search Pill */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <input
          type="text"
          placeholder="Search tenant, room or payment mode"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full h-11 pl-11 pr-4 rounded-full bg-card border border-border/70 text-sm text-foreground placeholder:text-muted-foreground shadow-xs focus:outline-none focus:ring-2 focus:ring-ring/30 transition-all"
        />
      </div>

      {/* Section Header & Rent Month Filter Pill */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <h2 className="text-base sm:text-lg font-semibold tracking-tight text-foreground">
          Transactions
        </h2>

        <label className="relative inline-flex items-center gap-1.5 rounded-full bg-card border border-border/80 px-3.5 py-1.5 text-xs font-semibold text-foreground shadow-xs cursor-pointer hover:bg-accent/40 transition-colors">
          <Calendar className="size-3.5 text-muted-foreground" />
          <span>
            {billingMonthFilter === 'All'
              ? 'All rent months'
              : formatBillingMonthLabel(billingMonthFilter) || billingMonthFilter}
          </span>
          <select
            aria-label="Filter by rent month"
            value={billingMonthFilter}
            onChange={(e) => setBillingMonthFilter(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          >
            <option value="All">All rent months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatBillingMonthLabel(m) || m}
              </option>
            ))}
          </select>
        </label>
      </div>

      {daily.length > 1 && (
        <section className="rounded-3xl bg-card border border-border p-4">
          <h3 className="text-sm font-semibold">Recent collection days</h3>
          <p className="text-xs text-muted-foreground">By receipt date · tap a bar for transactions</p>
          <div className="flex gap-1 mt-3">
            {daily.map(day => (
              <button key={day.dateKey} type="button"
                aria-label={day.label + ' · ' + rupees(day.amount)}
                title={rupees(day.amount)}
                onClick={() => document.getElementById('received-' + day.dateKey)?.focus()}
                className="flex flex-col justify-end items-center flex-1 gap-1 group">
                <span className="w-5 rounded-t-md bg-emerald-700 group-hover:bg-emerald-500"
                  style={{height: Math.max(2, day.amount * 72 / peak)}} />
                <span className="text-[11px] text-muted-foreground">{day.dateKey === 'unknown' ? 'N/A' : new Date(day.dateKey + 'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Grouped Transactions by Payment Date */}
      {groupedByDate.length === 0 ? (
        <div className="rounded-[28px] bg-card border border-border/70 p-8 text-center text-xs text-muted-foreground shadow-xs">
          No transactions match the current filter.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <div
              key={group.dateKey} id={'received-' + group.dateKey} tabIndex={-1} style={{scrollMarginTop: '6rem'}}
              className="rounded-[28px] bg-card border border-border/70 shadow-xs overflow-hidden"
            >
              <div className="px-4 pt-4 pb-2">
                <p className="text-xs font-semibold text-muted-foreground">
                  {group.label} · {rupees(group.items.reduce((sum, p) => sum + Number(p.amount || 0), 0))}
                </p>
              </div>

              <div className="divide-y divide-border/70">
                {group.items.map((payment) => {
                  const room = getTenantRoom(payment);
                  const rentMonthLabel = formatBillingMonthShortOnly(
                    payment.billing_month || payment.date?.substring(0, 7)
                  );
                  const rentScope =
                    (payment.type || 'Rent') === 'Rent'
                      ? rentMonthLabel
                        ? `${rentMonthLabel} rent`
                        : 'Rent'
                      : `${payment.type}${rentMonthLabel ? ` (${rentMonthLabel})` : ''}`;

                  return (
                    <div
                      key={payment.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openPayment(payment)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openPayment(payment);
                        }
                      }}
                      aria-label={`Edit payment from ${payment.tenantName || 'tenant'}`}
                      className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-accent/35 transition-colors group cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="size-10 rounded-2xl bg-[var(--lavender-soft)] text-[var(--lavender-foreground)] flex items-center justify-center shrink-0">
                          <CreditCard className="size-4" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[15px] text-foreground truncate leading-snug">
                            {payment.tenantName || `Tenant #${payment.tenantId}`}
                            {room ? ` · R-${room}` : ''}
                          </p>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {rentScope} · {payment.method || 'Other'}
                          </p>
                          {payment.notes && (
                            <p className="text-xs text-muted-foreground/85 italic truncate mt-0.5">
                              {payment.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <p className="text-base sm:text-[17px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          +₹{Number(payment.amount || 0).toLocaleString('en-IN')}
                        </p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPayment(payment);
                          }}
                          title="Edit payment"
                          aria-label={`Edit payment ${payment.id}`}
                          className="p-1.5 text-muted-foreground/70 hover:text-foreground hover:bg-accent rounded-lg transition-colors"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPayment(payment, true);
                          }}
                          title="Remove payment"
                          aria-label={`Remove payment ${payment.id}`}
                          className="p-1.5 text-muted-foreground/70 hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <EditPaymentSheet
        payment={editing?.payment || null}
        startWithRemove={!!editing?.remove}
        onClose={() => setEditing(null)}
        onChanged={handleChanged}
      />

      <RecordPaymentModal
        isOpen={isRecordOpen}
        onClose={() => setIsRecordOpen(false)}
        tenantsList={tenants}
        defaultMonth={billingMonthFilter !== 'All' ? billingMonthFilter : undefined}
      />
    </div>
  );
};

export default Payments;
