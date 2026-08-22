import React, { useState } from 'react';
import { useSupabase } from '../hooks/useSupabase';
import { useAuth } from '../context/AuthContext';
import { Payment, Tenant } from '../types';
import { IndianRupee, Trash2, Calendar, CreditCard } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Badge } from '@/components/ui/badge';

const Payments: React.FC = () => {
  const { data: payments, setData: setPayments } = useSupabase<Payment>('payments');
  const { data: tenants } = useSupabase<Tenant>('tenants');
  const { isDemo } = useAuth();
  const [deleteConfirm, setDeleteConfirm] = useState<{show: boolean, id: number | null}>({show: false, id: null});
  
  const sortedPayments = payments.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const totalCollected = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const getTenantRoom = (tenantId: string | number, tenantName?: string) => {
    const tenant = tenants.find(t => String(t.id) === String(tenantId) || (tenantName && t.name?.toLowerCase() === tenantName.toLowerCase()));
    return tenant?.roomNumber || (tenant as any)?.room_number || null;
  };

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
        const { error, data } = await supabase
          .from('payments')
          .delete()
          .eq('id', id)
          .select();
        
        if (error) throw error;

        if (!data || data.length === 0) {
            throw new Error("No rows deleted. RLS policy may have blocked the operation.");
        }

        console.log('✅ Payment deleted successfully');
    } catch (error: any) {
        console.error("Delete failed:", error);
        setPayments(previousPayments);
        
        let msg = `Failed to delete: ${error.message}`;
        if (error.code === '42501') {
            msg = "PERMISSION DENIED: Check your Supabase RLS policies for the 'payments' table.";
        }
        alert(msg);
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
        <div className="bg-secondary/60 border border-border text-foreground px-3.5 py-1.5 rounded-lg flex items-center gap-2">
            <IndianRupee className="size-4 text-emerald-600 dark:text-emerald-400" />
            <span className="font-bold text-base sm:text-lg font-mono">₹{totalCollected.toLocaleString()}</span>
            <span className="text-[11px] text-muted-foreground font-medium">Total</span>
        </div>
      </div>

      {/* Transactions Container */}
      <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
        <div className="p-3.5 border-b border-border bg-secondary/20 flex items-center justify-between">
            <h3 className="font-semibold text-xs sm:text-sm text-foreground">All Transactions ({sortedPayments.length})</h3>
        </div>

        {/* Mobile View: Cards */}
        <div className="block sm:hidden divide-y divide-border">
          {sortedPayments.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No transactions recorded yet.
            </div>
          ) : (
            sortedPayments.map((payment) => {
              const room = getTenantRoom(payment.tenantId, payment.tenantName);
              return (
                <div key={payment.id} className="p-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="font-semibold text-xs text-foreground truncate">
                        {payment.tenantName || 'Tenant #' + payment.tenantId}
                      </p>
                      {room && (
                        <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 font-mono shrink-0">
                          R-{room}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
                      <span>{payment.date}</span>
                      <span>•</span>
                      <span>{payment.method || 'UPI'}</span>
                      <span>•</span>
                      <span className="text-foreground">{payment.type || 'Rent'}</span>
                    </div>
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
                <th className="px-3.5 py-2.5">Date</th>
                <th className="px-3.5 py-2.5">Tenant</th>
                <th className="px-3.5 py-2.5">Room</th>
                <th className="px-3.5 py-2.5">Type</th>
                <th className="px-3.5 py-2.5">Method</th>
                <th className="px-3.5 py-2.5 text-right">Amount</th>
                <th className="px-3.5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sortedPayments.map((payment) => {
                const room = getTenantRoom(payment.tenantId, payment.tenantName);
                return (
                  <tr key={payment.id} className="hover:bg-muted/40 transition-colors">
                    <td className="px-3.5 py-2.5 text-muted-foreground font-mono text-xs">
                      {payment.date}
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-foreground">
                      {payment.tenantName || 'Tenant #' + payment.tenantId}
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
                    <td className="px-3.5 py-2.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-secondary text-foreground">
                        {payment.type || 'Rent'}
                      </span>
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

      {/* Delete Confirmation Modal */}
      {deleteConfirm.show && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-background w-full max-w-sm rounded-xl shadow-2xl border border-border p-6 animate-in zoom-in-95">
                <h3 className="text-lg font-semibold mb-2">Confirm Delete</h3>
                <p className="text-sm text-muted-foreground mb-6">
                    Are you sure you want to delete this payment record? This action cannot be undone.
                </p>
                <div className="flex gap-3">
                    <button 
                        onClick={() => setDeleteConfirm({show: false, id: null})}
                        className="flex-1 py-2 border border-border rounded-md hover:bg-accent"
                    >
                        Cancel
                    </button>
                    <button 
                        onClick={confirmDelete}
                        className="flex-1 py-2 bg-destructive text-destructive-foreground rounded-md hover:bg-destructive/90"
                    >
                        Delete
                    </button>
                </div>
            </div>
        </div>
      )}
    </div>
  );
};

export default Payments;
