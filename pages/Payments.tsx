import React, { useState, useMemo } from 'react';
import { useSupabase } from '../hooks/useSupabase';
import { useAuth } from '../context/AuthContext';
import { Payment, Tenant } from '../types';
import { IndianRupee, Trash2, Search, Plus } from 'lucide-react';
import { apiRequest, invalidateTables } from '../lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import PasswordDeleteModal from '../components/PasswordDeleteModal';
import RecordPaymentModal from '../components/RecordPaymentModal';

const formatBillingMonthLabel = (ym?: string | null) => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return null;
  const [y, m] = ym.split('-');
  const d = new Date(Number(y), Number(m) - 1, 1);
  return d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
};

const Payments: React.FC = () => {
  const { data: payments, setData: setPayments } = useSupabase<Payment>('payments');
  const { data: tenants } = useSupabase<Tenant>('tenants');
  const { isDemo } = useAuth();
  const [deleteConfirm, setDeleteConfirm] = useState<{show: boolean, id: number | null}>({show: false, id: null});
  const [billingMonthFilter, setBillingMonthFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [isRecordOpen, setIsRecordOpen] = useState(false);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    payments.forEach(p => {
      const m = p.billing_month || (p.date ? p.date.substring(0, 7) : '');
      if (m) months.add(m);
    });
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [payments]);

  const getTenantRoom = (payment: Payment) => {
    if (payment.room_number) return payment.room_number;
    const tenant = tenants.find(
      t => String(t.id) === String(payment.tenantId) || (payment.tenantName && t.name?.toLowerCase() === payment.tenantName.toLowerCase())
    );
    return tenant?.roomNumber || (tenant as any)?.room_number || null;
  };

  const sortedPayments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...payments]
      .filter(p => {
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
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [payments, billingMonthFilter, searchTerm, tenants]);

  const totalCollected = sortedPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const handleDelete = (id?: string | number) => {
      if (isDemo) {
          alert("Action Restricted: You are in Demo Mode. Cannot delete real data.");
          return;
      }

      if (!id) {
          alert("Error: Missing Record ID");
          return;
      }

      setDeleteConfirm({show: true, id: Number(id)});
  };

  const confirmDelete = async () => {
    const id = deleteConfirm.id;
    setDeleteConfirm({show: false, id: null});
    
    if (!id) return;

    const previousPayments = [...payments];
    setPayments(prev => prev.filter(p => p.id !== id));

    try {
      await apiRequest(`/admin/payments/${id}`, {
        method: 'DELETE',
      });
      invalidateTables('payments');
    } catch (error: any) {
      console.error("Delete failed:", error);
      setPayments(previousPayments);
      alert(`Failed to delete: ${error.message}`);
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-28 md:pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
           <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Payments</h1>
           <p className="text-xs sm:text-sm text-muted-foreground">Transaction history and financial receipts.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="bg-secondary/60 border border-border text-foreground px-3.5 py-1.5 rounded-lg flex items-center gap-2">
              <IndianRupee className="size-4 text-emerald-600 dark:text-emerald-400" />
              <span className="font-bold text-base sm:text-lg font-mono">₹{totalCollected.toLocaleString()}</span>
              <span className="text-[11px] text-muted-foreground font-medium">Total</span>
          </div>
          <Button size="sm" onClick={() => setIsRecordOpen(true)} className="h-9 text-xs gap-1.5">
            <Plus className="size-3.5" /> Record Payment
          </Button>
        </div>
      </div>

      {/* Transactions Container */}
      <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
        <div className="p-3.5 border-b border-border bg-secondary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <h3 className="font-semibold text-xs sm:text-sm text-foreground">All Transactions ({sortedPayments.length})</h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search tenant, room, mode..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 pr-3 h-8 text-xs bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-ring w-48"
                />
              </div>
              <select
                value={billingMonthFilter}
                onChange={(e) => setBillingMonthFilter(e.target.value)}
                className="h-8 px-2.5 text-xs bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                title="Filter by Rent Month"
              >
                <option value="All">All Rent Months</option>
                {availableMonths.map(m => (
                  <option key={m} value={m}>{formatBillingMonthLabel(m) || m}</option>
                ))}
              </select>
            </div>
        </div>

        {/* Mobile View: Cards */}
        <div className="block sm:hidden divide-y divide-border">
          {sortedPayments.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No transactions recorded yet.
            </div>
          ) : (
            sortedPayments.map((payment) => {
              const room = getTenantRoom(payment);
              const bmLabel = formatBillingMonthLabel(payment.billing_month || payment.date?.substring(0, 7));
              return (
                <div key={payment.id} className="p-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-semibold text-xs text-foreground truncate">
                        {payment.tenantName || 'Tenant #' + payment.tenantId}
                      </p>
                      {room && (
                        <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 font-mono shrink-0">
                          R-{room}
                        </Badge>
                      )}
                      {bmLabel && (
                        <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4 shrink-0">
                          {bmLabel}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5 flex-wrap">
                      <span>{payment.date}</span>
                      <span>•</span>
                      <span>{payment.method || 'UPI'}</span>
                      <span>•</span>
                      <span className="text-foreground">{payment.type || 'Rent'}</span>
                    </div>
                    {payment.notes && (
                      <p className="text-[10px] text-muted-foreground italic mt-0.5 truncate">{payment.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <p className="font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400">
                      +₹{Number(payment.amount || 0).toLocaleString()}
                    </p>
                    <button 
                      onClick={() => handleDelete(payment.id)}
                      className="p-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors"
                      title="Delete"
                      type="button"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop / Tablet View: Tight Compact Table */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-secondary/40 text-muted-foreground font-medium border-b border-border text-xs">
              <tr>
                <th className="px-3.5 py-2.5">Paid Date</th>
                <th className="px-3.5 py-2.5">Rent Month</th>
                <th className="px-3.5 py-2.5">Tenant</th>
                <th className="px-3.5 py-2.5">Room</th>
                <th className="px-3.5 py-2.5">Method</th>
                <th className="px-3.5 py-2.5 text-right">Amount</th>
                <th className="px-3.5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sortedPayments.map((payment) => {
                const room = getTenantRoom(payment);
                const bmLabel = formatBillingMonthLabel(payment.billing_month || payment.date?.substring(0, 7));
                return (
                  <tr key={payment.id} className="hover:bg-muted/40 transition-colors">
                    <td className="px-3.5 py-2.5 text-muted-foreground font-mono text-xs">
                      {payment.date}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <Badge variant="secondary" className="text-[10px] font-medium">
                        {bmLabel || payment.type || 'Rent'}
                      </Badge>
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-foreground">
                      <div>{payment.tenantName || 'Tenant #' + payment.tenantId}</div>
                      {payment.notes && (
                        <div className="text-[10px] text-muted-foreground font-normal">{payment.notes}</div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5">
                      {room ? (
                        <Badge variant="outline" className="text-[10px] font-mono">
                          Room {room}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-xs text-muted-foreground">
                      {payment.method || 'UPI'}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400">
                      +₹{Number(payment.amount || 0).toLocaleString()}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <button 
                        onClick={() => handleDelete(payment.id)}
                        className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors"
                        title="Delete Transaction"
                        type="button"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {sortedPayments.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-muted-foreground">
                    No transactions recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Password Protected Delete Confirmation Modal */}
      <PasswordDeleteModal
        open={deleteConfirm.show}
        onOpenChange={(open) => setDeleteConfirm(prev => ({ ...prev, show: open }))}
        title="Delete Payment Record"
        description="Are you sure you want to delete this payment record? Enter admin security code to confirm."
        itemDetails={
          deleteConfirm.id ? (
            <div className="flex items-center justify-between">
              <span>Transaction ID #{deleteConfirm.id}</span>
              <span className="font-bold text-destructive font-mono">
                ₹{payments.find(p => p.id === deleteConfirm.id)?.amount?.toLocaleString()}
              </span>
            </div>
          ) : undefined
        }
        onConfirm={confirmDelete}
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
