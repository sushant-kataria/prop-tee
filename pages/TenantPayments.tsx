import React, { useState, useEffect, useMemo } from 'react';
import { Payment, PaymentClaim, Tenant } from '../types';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { PageSkeleton } from '@/components/ui/skeleton';
import { RentDueLine, useToday } from '../components/RentDates';
import { formatBillingMonthShort } from '../lib/balances';
import { type MyDues, tenantDues } from '../lib/tenantDues';
import TenantPaySheet, { OWNER_FIRST_NAME } from '../components/TenantPaySheet';

const PG_NAME = 'Ashirwad PG';
const rupees = (value: unknown) => '₹' + Number(value || 0).toLocaleString('en-IN');
const fullMonth = (ym: string) => /^\d{4}-\d{2}$/.test(ym || '')
  ? new Date(ym + '-01T12:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : ym;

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

  const openPay = () => {
    setPayAmount(totalDue > 0 ? totalDue : Number(tenant?.rentAmount || 0));
    setIsPayModalOpen(true);
  };

  return (
    <div className="px-5 pt-4 md:px-8 max-w-xl mx-auto space-y-5 animate-in fade-in duration-300">
      <div>
        <h1 className="text-[30px] leading-tight font-semibold tracking-tight">Payments</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Your rent and everything you've paid.</p>
      </div>

      {tenant && (
        <>
          <section className={`rounded-3xl p-5 space-y-4 ${totalDue > 0 ? 'sand' : 'sage'}`}>
            <div>
              <p className="text-base font-medium">Balance due</p>
              <p className="text-[42px] tracking-tight leading-tight font-bold">{rupees(totalDue)}</p>
              {totalDue === 0 && <p className="text-sm text-muted-foreground">All dues clear 🎉</p>}
              <RentDueLine owed={totalDue} tenant={tenant} payments={payments} roomHistory={dues.roomHistory && balance?.ledger}/>
            </div>
            {totalDue > 0 && (
              <ul className="space-y-1 text-sm" aria-label="Unpaid months">
                {balance!.unpaid.map((m) => (
                  <li key={m.month} className="flex justify-between gap-3">
                    <span>{formatBillingMonthShort(m.month)}</span>
                    <span className="font-medium">{rupees(m.remainingDue)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Button className="w-full h-13 text-base" onClick={openPay}>I've paid, tell {OWNER_FIRST_NAME}</Button>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-sm text-muted-foreground">Monthly rent</p>
              <p className="text-2xl font-semibold tracking-tight mt-0.5">{rupees(tenant.rentAmount)}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Room {tenant.roomNumber || 'N/A'}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-sm text-muted-foreground">Paid this month</p>
              <p className="text-2xl font-semibold tracking-tight mt-0.5">{rupees(totalPaidThisMonth)}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {totalPaidThisMonth > 0 ? 'Payment verified' : 'No payments this month'}
              </p>
            </div>
          </div>
        </>
      )}

      {/* Payments the tenant reported that the owner has not approved yet */}
      {visibleClaims.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">Waiting for {OWNER_FIRST_NAME}</h2>
          <div className="rounded-2xl border border-border bg-card px-4 divide-y divide-border">
            {visibleClaims.map((claim) => (
              <div key={claim.id} className="py-3.5">
                <div className="flex justify-between gap-3 text-base">
                  <p className="min-w-0">Rent for {fullMonth(claim.billing_month)}</p>
                  <span className="font-medium shrink-0">{rupees(claim.amount)}</span>
                </div>
                <p className={`text-xs mt-0.5 ${claim.status === 'rejected' ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {claim.status === 'rejected'
                    ? `Not accepted${claim.reject_reason ? `: ${claim.reject_reason}` : ''}. Please contact the PG office.`
                    : `Being checked. It counts once ${OWNER_FIRST_NAME} checks it.`}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {payments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center">
          <h2 className="text-base font-medium">No payment history yet</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-xs mx-auto">
            Once rent is paid through UPI or logged by the owner, your receipts will appear here.
          </p>
          {!tenant && <Button variant="outline" className="mt-4" onClick={openPay}>I've paid rent</Button>}
        </div>
      ) : (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">All payment receipts ({payments.length})</h2>
          {receiptError && <p role="alert" className="text-sm text-destructive">Could not download the receipt. Please try again.</p>}
          <div className="rounded-2xl border border-border bg-card px-4 divide-y divide-border">
            {payments.map((payment) => (
              <div key={payment.id} className="py-3.5">
                <div className="flex justify-between gap-3 text-base">
                  <p className="min-w-0 break-words">
                    {payment.type || 'Rent Payment'}
                    {payment.type === 'Rent' && payment.billing_month ? ` for ${fullMonth(payment.billing_month)}` : ''}
                  </p>
                  <span className="font-medium shrink-0">{rupees(payment.amount)}</span>
                </div>
                <div className="flex justify-between items-center gap-3 mt-0.5">
                  <p className="text-xs text-muted-foreground min-w-0">
                    {payment.date
                      ? new Date(payment.date).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })
                      : 'No date'}
                    {' · '}{payment.method || 'UPI'}{' · Completed'}
                  </p>
                  {tenant && payment.id != null && (
                    <button
                      type="button"
                      className="shrink-0 -my-3 -mr-2 px-2 py-3 text-sm font-medium"
                      onClick={async () => {
                        setReceiptError(false);
                        try { await downloadReceipt(payment, tenant.name); }
                        catch { setReceiptError(true); }
                      }}
                    >
                      Download PDF
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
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
