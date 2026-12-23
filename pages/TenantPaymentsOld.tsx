import React, { useState, useEffect, useMemo } from 'react';
import { Payment, PaymentClaim, Tenant } from '../types';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { 
  CreditCard, IndianRupee, Calendar, Loader2, QrCode, Copy, Check, 
  ExternalLink, Smartphone, CheckCircle2, ArrowUpRight, Clock, XCircle, Upload
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { PageSkeleton } from '@/components/ui/skeleton';
import { RentDueLine, useToday } from '../components/RentDates';
import { formatBillingMonthShort } from '../lib/balances';
import { type MyDues, tenantDues } from '../lib/tenantDues';
import TenantPaySheet, { OWNER_FIRST_NAME } from '../components/TenantPaySheet';

const PG_NAME = 'Ashirwad PG';

// Render with system fonts so resident names and the rupee symbol survive export.
async function downloadReceipt(payment: Payment, name: string) {
  const { jsPDF } = await import('jspdf');
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1400;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, 1200, 1400);
  ctx.fillStyle = '#123c2e';
  ctx.fillRect(0, 0, 1200, 370);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText(PG_NAME + '  /  Payment receipt', 80, 120);
  ctx.font = 'bold 92px sans-serif';
  ctx.fillText('₹' + Number(payment.amount).toLocaleString('en-IN'), 80, 270, 1040);
  const fields = [
    ['Resident', name],
    ['Date received', payment.date],
    ['Payment type', payment.type],
    ['Billing month', payment.billing_month],
    ['Method', payment.method],
    ['Reference', payment.id],
  ];
  fields.forEach(([label, value], i) => {
    const y = 500 + i * 145;
    ctx.fillStyle = '#54655d';
    ctx.font = '36px sans-serif';
    ctx.fillText(String(label), 80, y);
    ctx.fillStyle = '#123c2e';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(String(value ?? '—'), 80, y + 56, 1040);
  });
  const pdf = new jsPDF({ unit: 'mm', format: [150, 175] });
  pdf.addImage(canvas, 'PNG', 0, 0, 150, 175, undefined, 'FAST');
  pdf.save('Ashirwad-PG-receipt-' + payment.id + '.pdf');
}

const TenantPayments: React.FC = () => {
  const { user } = useAuth();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [receiptError, setReceiptError] = useState(false);
  const today = useToday();
  const [dues, setDues] = useState<MyDues>({ payments: [] });
  const payments = dues.payments;
  const [loadError, setLoadError] = useState(false);
  const [claims, setClaims] = useState<PaymentClaim[]>([]);
  const [loading, setLoading] = useState(true);

  // Pay sheet
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState<number>(0);

  useEffect(() => {
    if (user?.id) {
      fetchTenantAndPayments();
    } else {
      setLoading(false);
    }
  }, [user?.id]);

  const fetchTenantAndPayments = async () => {
    try {
      const res = await apiRequest<MyDues & { tenant: Tenant | null; claims?: PaymentClaim[] }>('/my/dashboard');
      if (res?.tenant) {
        setTenant(res.tenant);
        setPayAmount(Number(res.tenant.rentAmount) || 0);
        setDues({ payments: res.payments || [], roomHistory: res.roomHistory, monthBilled: res.monthBilled });
        setClaims(res.claims || []);
      }
    } catch (error) {
      console.error('Error fetching payments:', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  const balance = useMemo(() => tenant && tenantDues(tenant, dues, today), [tenant, dues, today]);
  const totalPaidThisMonth = balance?.summary.currentMonthPaid ?? 0;
  const totalDue = balance?.total ?? 0;
  const oldestUnpaid = balance?.unpaid[0]?.month;

  const visibleClaims = claims.filter(c => c.status !== 'approved').slice(0, 6);

  if (loading) {
    return (
      <PageSkeleton cards={2} rows={4} />
    );
  }

  if (loadError) {
    return <p role="alert" className="p-6 text-base">Could not load your payments. Please refresh to try again.</p>;
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8 animate-in fade-in duration-300 pb-28 md:pb-12">
      {/* Header & Quick Pay Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[30px] leading-tight font-semibold tracking-tight text-foreground">Payments</h1>
          <p className="text-base text-muted-foreground mt-0.5">
            Your rent and everything you've paid.
          </p>
        </div>
        <Button 
          onClick={() => {
            setPayAmount(totalDue > 0 ? totalDue : Number(tenant?.rentAmount || 0));
            setIsPayModalOpen(true);
          }}
          className="h-12 px-5 gap-2 text-base shrink-0"
        >
          I've paid, tell {OWNER_FIRST_NAME}
        </Button>
      </div>

      {/* Monthly Summary Cards */}
      {tenant && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="p-4 rounded-xl border border-border bg-card">
            <p className="text-xs text-muted-foreground font-medium">Monthly Rent</p>
            <p className="text-xl sm:text-2xl font-semibold font-mono text-foreground mt-1">
              ₹{Number(tenant.rentAmount || 0).toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">Room {tenant.roomNumber || 'N/A'}</p>
          </div>
          <div className="p-4 rounded-xl border border-border bg-card">
            <p className="text-xs text-muted-foreground font-medium">Paid This Month</p>
            <p className="text-xl sm:text-2xl font-semibold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
              ₹{totalPaidThisMonth.toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {totalPaidThisMonth > 0 ? 'Payment verified' : 'No payments this month'}
            </p>
          </div>
          <div className={`p-4 rounded-xl border ${totalDue > 0 ? 'bg-amber-500/10 border-amber-500/30' : 'bg-card border-border'}`}>
            <p className="text-xs text-muted-foreground font-medium">Current Balance Due</p>
            <p className={`text-xl sm:text-2xl font-semibold font-mono mt-1 ${totalDue > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-600'}`}>
              ₹{totalDue.toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {totalDue === 0 ? 'All dues clear 🎉'
                : balance!.unpaid.map(m => `${formatBillingMonthShort(m.month)} ₹${m.remainingDue.toLocaleString('en-IN')}`).join(' · ')}
            </p>
            <div className="mt-2"><RentDueLine owed={totalDue} tenant={tenant} payments={payments} roomHistory={dues.roomHistory && balance?.ledger}/></div>
          </div>
        </div>
      )}

      {/* Payments the tenant reported that the owner has not approved yet */}
      {visibleClaims.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Waiting for {OWNER_FIRST_NAME}</h3>
          {visibleClaims.map((claim) => (
            <div
              key={claim.id}
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                claim.status === 'rejected' ? 'border-destructive/30 bg-destructive/5' : 'border-amber-500/30 bg-amber-500/5'
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  ₹{Number(claim.amount).toLocaleString('en-IN')}{' '}
                  <span className="font-normal text-muted-foreground">for {claim.billing_month}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {claim.status === 'rejected'
                    ? `Not accepted${claim.reject_reason ? `: ${claim.reject_reason}` : ''}. Please contact the PG office.`
                    : `Being checked. It counts once ${OWNER_FIRST_NAME} checks it.`}
                </p>
              </div>
              {claim.status === 'rejected' ? (
                <XCircle className="size-5 text-destructive shrink-0" />
              ) : (
                <Clock className="size-5 text-amber-600 shrink-0" />
              )}
            </div>
          ))}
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
            onClick={() => {
              setPayAmount(totalDue > 0 ? totalDue : Number(tenant?.rentAmount || 0));
              setIsPayModalOpen(true);
            }}
          >
            <Smartphone className="size-3.5" /> I've paid rent
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {receiptError && <p role="alert">Could not download the receipt. Please try again.</p>}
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
                      <Badge variant="secondary" className="text-xs font-normal py-0">
                        {payment.method || 'UPI'}
                      </Badge>
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border">
                  {tenant && payment.id != null && (
                    <Button variant="outline" onClick={async () => {
                      setReceiptError(false);
                      try { await downloadReceipt(payment, tenant.name); }
                      catch { setReceiptError(true); }
                    }}>Download PDF</Button>
                  )}
                  <div className="text-left sm:text-right">
                    <p className="text-base sm:text-lg font-semibold font-mono text-emerald-600 dark:text-emerald-400">
                      ₹{Number(payment.amount || 0).toLocaleString()}
                    </p>
                    <span className="text-xs text-muted-foreground font-semibold">Completed</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <TenantPaySheet
        open={isPayModalOpen}
        onOpenChange={setIsPayModalOpen}
        defaultAmount={payAmount}
        defaultMonth={oldestUnpaid}
        onSent={(claim) => setClaims((prev) => [claim, ...prev])}
      />
    </div>
  );
};

export default TenantPayments;
