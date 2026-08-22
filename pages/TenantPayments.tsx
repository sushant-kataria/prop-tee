import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { Payment, Tenant } from '../types';
import { 
  CreditCard, IndianRupee, Calendar, Loader2, QrCode, Copy, Check, 
  ExternalLink, Smartphone, CheckCircle2, ArrowUpRight 
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

const UPI_ID = 'ashirwadpg@upi';
const PG_NAME = 'Ashirwad PG';

const TenantPayments: React.FC = () => {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  // UPI Payment Modal State
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [transactionRef, setTransactionRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);

  useEffect(() => {
    fetchTenantAndPayments();
  }, []);

  const fetchTenantAndPayments = async () => {
    try {
      const userEmail = localStorage.getItem('pg_user_email');
      const { data: { user } } = await supabase.auth.getUser();

      let tenantQuery = supabase.from('tenants').select('*');

      if (user?.id) {
        tenantQuery = tenantQuery.eq('auth_user_id', user.id);
      } else if (userEmail) {
        tenantQuery = tenantQuery.eq('email', userEmail.toLowerCase().trim());
      }

      const { data: tenantData, error: tenantError } = await tenantQuery.maybeSingle();

      if (tenantError || !tenantData) {
        console.error('Error fetching tenant:', tenantError);
        setLoading(false);
        return;
      }

      setTenant(tenantData);
      setPayAmount(Number(tenantData.rentAmount) || 0);

      // Fetch payments for this tenant
      const { data: paymentsData } = await supabase
        .from('payments')
        .select('*')
        .eq('tenantId', tenantData.id)
        .order('date', { ascending: false });

      setPayments(paymentsData || []);
    } catch (error) {
      console.error('Error fetching payments:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyUpi = () => {
    navigator.clipboard.writeText(UPI_ID);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const currentMonth = useMemo(() => new Date().toISOString().slice(0, 7), []);

  const totalPaidThisMonth = useMemo(() => {
    return payments
      .filter(p => p.date?.startsWith(currentMonth) && p.type === 'Rent')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }, [payments, currentMonth]);

  const rentDueThisMonth = useMemo(() => {
    const rent = Number(tenant?.rentAmount) || 0;
    return Math.max(0, rent - totalPaidThisMonth);
  }, [tenant, totalPaidThisMonth]);

  // Generate UPI deep link intent
  const upiIntentUrl = useMemo(() => {
    const amount = payAmount || rentDueThisMonth || tenant?.rentAmount || 0;
    const note = encodeURIComponent(`Rent for ${tenant?.name || 'Ashirwad PG'}`);
    return `upi://pay?pa=${UPI_ID}&pn=${encodeURIComponent(PG_NAME)}&am=${amount}&cu=INR&tn=${note}`;
  }, [payAmount, rentDueThisMonth, tenant]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;

    setSubmitting(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const newPayment = {
        tenantId: tenant.id,
        amount: Number(payAmount) || Number(tenant.rentAmount) || 0,
        date: today,
        type: 'Rent',
        method: paymentMethod || 'UPI',
      };

      const { data, error } = await supabase
        .from('payments')
        .insert([newPayment])
        .select()
        .single();

      if (error) throw error;

      setPaymentSuccess(true);
      setPayments(prev => [data, ...prev]);
      
      setTimeout(() => {
        setIsPayModalOpen(false);
        setPaymentSuccess(false);
        setTransactionRef('');
      }, 2000);
    } catch (err) {
      console.error('Failed to submit payment:', err);
      alert('Failed to record payment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="size-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading payments...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8 animate-in fade-in duration-300 pb-28 md:pb-12">
      {/* Header & Quick Pay Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Payment History</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            View your rent receipts and pay pending dues via UPI.
          </p>
        </div>
        <Button 
          onClick={() => {
            setPayAmount(rentDueThisMonth > 0 ? rentDueThisMonth : Number(tenant?.rentAmount || 0));
            setIsPayModalOpen(true);
          }}
          className="bg-primary text-primary-foreground font-semibold h-10 px-4 gap-2 shadow-sm shrink-0"
        >
          <Smartphone className="size-4" />
          Pay Rent via UPI
        </Button>
      </div>

      {/* Monthly Summary Cards */}
      {tenant && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="p-4 rounded-xl border border-border bg-card">
            <p className="text-xs text-muted-foreground font-medium">Monthly Rent</p>
            <p className="text-xl sm:text-2xl font-bold font-mono text-foreground mt-1">
              ₹{Number(tenant.rentAmount || 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Room {tenant.roomNumber || 'N/A'}</p>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <p className="text-xs text-muted-foreground font-medium">Paid This Month</p>
            <p className="text-xl sm:text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
              ₹{totalPaidThisMonth.toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {totalPaidThisMonth > 0 ? 'Payment verified' : 'No payments this month'}
            </p>
          </div>
          <div className={`p-4 rounded-xl border ${rentDueThisMonth > 0 ? 'bg-amber-500/10 border-amber-500/30' : 'bg-card border-border'}`}>
            <p className="text-xs text-muted-foreground font-medium">Current Balance Due</p>
            <p className={`text-xl sm:text-2xl font-bold font-mono mt-1 ${rentDueThisMonth > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-600'}`}>
              ₹{rentDueThisMonth.toLocaleString()}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {rentDueThisMonth === 0 ? 'All dues clear 🎉' : 'Pending for current month'}
            </p>
          </div>
        </div>
      )}

      {/* Payment Transactions Register */}
      {payments.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border rounded-2xl bg-card/50">
          <CreditCard className="size-12 mx-auto mb-3 text-muted-foreground/50" />
          <h3 className="font-semibold text-foreground">No payment history yet</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
            Once rent is paid through UPI or logged by the owner, your receipts will appear here.
          </p>
          <Button 
            size="sm" 
            variant="outline" 
            className="mt-4 text-xs gap-1.5"
            onClick={() => setIsPayModalOpen(true)}
          >
            <Smartphone className="size-3.5" /> Pay Now via UPI
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-foreground">All Payment Receipts ({payments.length})</h3>
          <div className="grid gap-3">
            {payments.map((payment) => (
              <div 
                key={payment.id} 
                className="bg-card p-4 rounded-xl border border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:border-primary/40 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="size-10 sm:size-11 rounded-lg bg-secondary flex items-center justify-center shrink-0">
                    <IndianRupee className="size-5 text-foreground" />
                  </div>
                  <div className="min-w-0 flex-1 truncate">
                    <p className="font-semibold text-foreground text-sm sm:text-base truncate">
                      {payment.type || 'Rent Payment'}
                    </p>
                    <p className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                      <Calendar className="size-3.5 shrink-0" />
                      <span>
                        {payment.date 
                          ? new Date(payment.date).toLocaleDateString('en-IN', {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric'
                            })
                          : 'No date'}
                      </span>
                      <span>•</span>
                      <Badge variant="secondary" className="text-[10px] font-normal py-0">
                        {payment.method || 'UPI'}
                      </Badge>
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border">
                  <div className="text-left sm:text-right">
                    <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      ₹{Number(payment.amount || 0).toLocaleString()}
                    </p>
                    <span className="text-[10px] text-muted-foreground uppercase font-semibold">Completed</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PAY RENT VIA UPI MODAL */}
      {/* ========================================================================= */}
      <Dialog open={isPayModalOpen} onOpenChange={setIsPayModalOpen}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Smartphone className="size-5 text-primary" />
              Pay Rent via UPI
            </DialogTitle>
            <DialogDescription>
              Pay directly using Google Pay, PhonePe, Paytm, or BHIM.
            </DialogDescription>
          </DialogHeader>

          {paymentSuccess ? (
            <div className="py-8 text-center space-y-3 animate-in zoom-in-95">
              <CheckCircle2 className="size-14 text-emerald-500 mx-auto" />
              <h3 className="text-lg font-bold text-foreground">Payment Recorded!</h3>
              <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                Thank you! Your payment receipt has been appended to your history.
              </p>
            </div>
          ) : (
            <form onSubmit={handleRecordPayment} className="space-y-4 pt-1">
              {/* UPI ID Box with Copy Button */}
              <div className="p-3.5 rounded-xl bg-secondary/50 border border-border space-y-2">
                <p className="text-xs text-muted-foreground font-medium">Ashirwad PG Official UPI ID</p>
                <div className="flex items-center justify-between bg-background p-2.5 rounded-lg border border-border">
                  <span className="font-mono font-bold text-sm text-foreground">{UPI_ID}</span>
                  <Button 
                    type="button"
                    size="sm" 
                    variant="ghost" 
                    onClick={handleCopyUpi} 
                    className="h-7 px-2.5 text-xs gap-1 text-primary hover:text-primary"
                  >
                    {copiedUpi ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                    {copiedUpi ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>

              {/* Direct UPI Intent Button (Mobile) */}
              <a 
                href={upiIntentUrl}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 px-4 rounded-lg flex items-center justify-center gap-2 text-sm shadow-sm transition-colors text-center"
              >
                <Smartphone className="size-4" />
                Pay via UPI App (GPay / PhonePe)
                <ArrowUpRight className="size-4" />
              </a>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-border"></div>
                <span className="flex-shrink mx-3 text-[11px] text-muted-foreground uppercase font-semibold">Or Record Details</span>
                <div className="flex-grow border-t border-border"></div>
              </div>

              {/* Amount Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Amount (₹)</label>
                <Input
                  type="number"
                  required
                  value={payAmount || ''}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  placeholder="Enter rent amount"
                  className="h-10 text-sm font-mono"
                />
              </div>

              {/* Payment Mode */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Payment Mode</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="UPI">UPI (GPay / PhonePe / Paytm)</option>
                  <option value="Net Banking">Net Banking / IMPS</option>
                  <option value="Cash">Cash to Warden</option>
                </select>
              </div>

              {/* Transaction ID / UTR */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Transaction ID / UTR Number (Optional)</label>
                <Input
                  type="text"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="e.g. 324109823412"
                  className="h-10 text-xs sm:text-sm font-mono"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full h-10 font-semibold text-sm"
              >
                {submitting ? <Loader2 className="size-4 animate-spin mr-2" /> : null}
                {submitting ? 'Recording Payment...' : 'I Have Paid — Save Receipt'}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default TenantPayments;
