import React, { useEffect, useState } from 'react';
import { X, Calendar, DollarSign, Phone, Mail, Home } from 'lucide-react';
import { Tenant, Payment } from '../types';
import { apiRequest } from '../lib/api';

interface TenantDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenant: Tenant | null;
}

const TenantDetailsModal: React.FC<TenantDetailsModalProps> = ({ isOpen, onClose, tenant }) => {
  const [history, setHistory] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen && tenant?.id) {
      fetchHistory(tenant.id);
    }
  }, [isOpen, tenant]);

  const fetchHistory = async (tenantId: string | number) => {
    setLoading(true);
    try {
      const res = await apiRequest<{ payments: Payment[] }>(`/admin/tenants/${tenantId}`);
      setHistory(res?.payments || []);
    } catch (err) {
      console.error('Failed to fetch payment history:', err);
      setHistory([]);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !tenant) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-background w-full max-w-2xl rounded-xl shadow-2xl border border-border flex flex-col animate-in zoom-in-95 duration-200 max-h-[85vh]">
        <div className="flex justify-between items-center p-6 border-b border-border">
          <div className="flex items-center gap-4">
             <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center text-primary-foreground text-xl font-bold">
                {tenant.name.charAt(0)}
             </div>
             <div>
                 <h3 className="text-xl font-bold text-foreground">{tenant.name}</h3>
                 <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-medium uppercase tracking-wide ${
                    tenant.status === 'Active' ? 'bg-foreground text-background' : 'bg-secondary text-foreground'
                 }`}>
                     {tenant.status}
                 </span>
             </div>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 border-b border-border">
             <div className="space-y-3">
                 <div className="flex items-center gap-3 text-sm text-muted-foreground">
                     <Home className="w-4 h-4" /> Room {tenant.roomNumber}
                 </div>
                 <div className="flex items-center gap-3 text-sm text-muted-foreground">
                     <Calendar className="w-4 h-4" /> Joined {tenant.joinDate || 'N/A'}
                     {tenant.status === 'Left' && tenant.left_date ? ` • Left ${tenant.left_date}` : ''}
                 </div>
                 <div className="flex items-center gap-3 text-sm text-muted-foreground">
                     <DollarSign className="w-4 h-4" /> Rent: ₹{tenant.rentAmount}
                 </div>
             </div>
             <div className="space-y-3">
                 <div className="flex items-center gap-3 text-sm text-muted-foreground">
                     <Phone className="w-4 h-4" /> {tenant.phone}
                 </div>
                 <div className="flex items-center gap-3 text-sm text-muted-foreground">
                     <Mail className="w-4 h-4" /> {tenant.email || 'No email'}
                 </div>
                 <div className="flex items-center gap-3 text-sm">
                     <span className="font-medium text-foreground">Current Status:</span>
                     <span className={tenant.rentStatus === 'Paid' ? 'font-bold' : 'font-bold text-muted-foreground'}>
                        {tenant.rentStatus}
                     </span>
                 </div>
             </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
            {tenant.notes && (
              <div className="mb-4 p-3 rounded-lg bg-secondary/40 border border-border text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">Note: </span>{tenant.notes}
              </div>
            )}
            <h4 className="font-semibold mb-4 text-sm uppercase tracking-wide text-muted-foreground">Payment History ({history.length})</h4>
            {loading ? (
                <div className="text-center py-4">Loading history...</div>
            ) : history.length === 0 ? (
                <div className="text-center py-4 text-muted-foreground">No payment history found.</div>
            ) : (
                <div className="space-y-2">
                    {history.map(pay => {
                        const bm = pay.billing_month && /^\d{4}-\d{2}$/.test(pay.billing_month)
                          ? new Date(Number(pay.billing_month.split('-')[0]), Number(pay.billing_month.split('-')[1]) - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' })
                          : null;
                        return (
                          <div key={pay.id} className="flex justify-between items-center p-3 rounded-lg bg-secondary/30 border border-border gap-3">
                              <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <p className="font-medium text-sm text-foreground">{pay.type}</p>
                                    {bm && (
                                      <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-semibold">
                                        {bm}
                                      </span>
                                    )}
                                    {pay.room_number && (
                                      <span className="px-1.5 py-0.5 rounded bg-secondary text-foreground text-[10px] font-mono">
                                        Room {pay.room_number}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-muted-foreground mt-0.5">{pay.date} • {pay.method}</p>
                                  {pay.notes && (
                                    <p className="text-[11px] text-muted-foreground italic mt-0.5">{pay.notes}</p>
                                  )}
                              </div>
                              <span className="font-mono font-medium shrink-0">+ ₹{Number(pay.amount || 0).toLocaleString()}</span>
                          </div>
                        );
                    })}
                </div>
            )}
        </div>
      </div>
    </div>
  );
};

export default TenantDetailsModal;