import { SecurityDeposit } from '../components/SecurityDeposit';
import { RentDates, RentDueLine, useToday } from '../components/RentDates';
import { formatBillingMonthShort } from '../lib/balances';
import { type MyDues, tenantDues } from '../lib/tenantDues';
import React, { useState, useEffect } from 'react';
import { AlertCircle, ChevronRight } from 'lucide-react';
import { Tenant, Payment, Complaint, PaymentClaim } from '../types';
import TenantPaySheet, { OWNER_FIRST_NAME } from '../components/TenantPaySheet';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { PageSkeleton } from '@/components/ui/skeleton';

const TenantDashboard: React.FC<{ profile?: boolean }> = ({ profile }) => {
  const navigate = useNavigate();
  const { user: authUser, signOut } = useAuth();
  const [tenantData, setTenantData] = useState<Tenant | null>(null);
  const today = useToday();
  const [dues, setDues] = useState<MyDues>({ payments: [] });
  const payments = dues.payments;
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [claims, setClaims] = useState<PaymentClaim[]>([]);
  const [payOpen, setPayOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    fetchTenantData();
  }, [authUser?.id, authUser?.email]);

  const fetchTenantData = async () => {
    try {
      setLoading(true);
      setError('');
      setPending(false);

      if (!authUser?.id) {
        throw new Error('No user session found. Please log in again.');
      }

      const res = await apiRequest<{
        tenant: Tenant | null;
        payments: Payment[];
        roomHistory?: MyDues['roomHistory'];
        monthBilled?: boolean;
        complaints: Complaint[];
        claims?: PaymentClaim[];
      }>('/my/dashboard');

      const tenant = res?.tenant;
      if (!tenant) {
        setError('Tenant Not Found');
        setLoading(false);
        return;
      }

      if (tenant.application_status === 'pending') {
        localStorage.setItem('pg_application_status', 'pending');
        setPending(true);
        setTenantData(tenant);
        setLoading(false);
        return;
      }
      if (tenant.application_status === 'rejected') {
        setError('This application was not approved');
        setLoading(false);
        return;
      }

      setTenantData(tenant);
      setDues({ payments: res?.payments || [], roomHistory: res?.roomHistory, monthBilled: res?.monthBilled });
      setComplaints(res?.complaints || []);
      setClaims(res?.claims || []);
    } catch (err: any) {
      console.error('❌ Error loading tenant data:', err);
      setError(err.message || 'Failed to load tenant data');
      setTenantData(null);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <PageSkeleton cards={2} rows={3} />
    );
  }

  if (pending && tenantData) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] p-4">
        <div className="bg-card p-6 sm:p-8 rounded-2xl shadow-xl border border-border text-center max-w-md w-full">
          <h2 className="text-lg sm:text-xl font-semibold mb-2">Application received</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Thank you, {tenantData.name}. The office is reviewing your details. You can use this dashboard after a room is assigned.
          </p>
          <p className="text-xs text-muted-foreground break-all">{tenantData.email}</p>
        </div>
      </div>
    );
  }

  if (error || !tenantData) {
    const missing = error === 'Tenant Not Found';
    const userEmail = authUser?.email || localStorage.getItem('pg_user_email');
    
    return (
      <div className="flex items-center justify-center min-h-screen p-4">
        <div className="bg-card p-6 sm:p-8 rounded-2xl shadow-xl border border-border text-center max-w-md w-full">
          <div className="w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8 text-destructive" />
          </div>
          <h2 className="text-xl font-semibold mb-2 text-foreground">{missing ? 'No matching KYC record' : 'Rent details unavailable'}</h2>
          <p className="text-base text-muted-foreground mb-6">
            {missing ? <>
              We couldn’t match <strong className="break-all text-foreground">{userEmail || 'this email'}</strong>.
              Sign in with your KYC email or contact the PG office to correct your record. You don’t need to submit KYC again.
            </> : error === 'This application was not approved'
              ? 'Your application was not approved. Contact the PG office for help.'
              : 'Please try again. If the problem continues, contact the PG office.'}
          </p>
          <div className="flex flex-col gap-3">
            <button
              onClick={() => {
                void signOut();
              }}
              className="bg-primary text-primary-foreground px-6 py-2.5 rounded-lg hover:bg-primary/90 font-medium transition-colors text-sm"
            >
              {missing ? 'Sign out and use another email' : 'Sign out'}
            </button>
            <button
              onClick={fetchTenantData}
              className="bg-secondary text-secondary-foreground px-6 py-2.5 rounded-lg hover:bg-secondary/90 font-medium transition-colors text-sm"
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { month: thisMonth, ledger, summary, unpaid, total: stillDue } = tenantDues(tenantData, dues, today);
  const monthName = formatMonth(thisMonth);
  const rent = summary.currentMonthExpected;
  const paidThisMonth = summary.currentMonthPaid;
  const owesEarlier = summary.previousPendingTotal > 0;
  const unpaidMonths = owesEarlier && (
    <ul className="space-y-1 text-sm" aria-label="Unpaid months">
      {unpaid.map((m) => (
        <li key={m.month} className="flex justify-between gap-3">
          <span>{formatBillingMonthShort(m.month)}</span>
          <span className="font-medium">₹{m.remainingDue.toLocaleString('en-IN')}</span>
        </li>
      ))}
    </ul>
  );
  const paidPct = rent > 0 ? Math.min(100, Math.round((paidThisMonth / rent) * 100)) : 0;
  const waiting = claims.filter((c) => c.status === 'pending');
  const waitingTotal = waiting.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  const openComplaints = complaints.filter((c) => c.status !== 'Resolved').length;
  const firstName = (tenantData.name || '').trim().split(/\s+/)[0] || 'there';
  const displayFirst = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase();

  const formatDay = (d?: string | null) =>
    d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';

  if (profile) {
    const movedIn = tenantData.joinDate || tenantData.moveInDate;
    const initials = tenantData.name?.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
    const money = (value: number) => '₹' + value.toLocaleString('en-IN');
    return (
      <div className="workspace-page max-w-xl mx-auto px-5 pt-2 space-y-3">
        <h1 className="text-3xl font-bold tracking-tight">My profile</h1>
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="sage rounded-full size-14 shrink-0 grid place-items-center text-xl font-semibold">{initials || 'PG'}</span>
          <div className="min-w-0">
            <h2 className="text-xl font-semibold break-words">{tenantData.name}</h2>
            <p className="text-sm text-muted-foreground">{tenantData.roomNumber ? 'Room ' + tenantData.roomNumber : 'Room unassigned'}</p>
          </div>
        </div>
        <section className="figure pine">
          <h2 className="kicker">{owesEarlier ? 'Total rent due' : `${monthName} rent · Remaining`}</h2>
          <strong>{money(stillDue)}</strong>
          {unpaidMonths}
          {rent > 0 && <>
            <div className="h-2 w-full rounded-full bg-white/20 overflow-hidden mt-2">
              <div className="h-full rounded-full bg-[#c4efb2]" style={{ width: paidPct + '%' }} />
            </div>
            <div className="entry w-full text-sm"><span>{money(paidThisMonth)} paid{owesEarlier ? ` for ${monthName}` : ''}</span><span>{money(rent)} total</span></div>
          </>}
          {waitingTotal > 0 && <small>{money(waitingTotal)} awaiting confirmation</small>}
          <button className="entry w-full mt-1 border-t border-white/20 pt-2 text-sm font-semibold" onClick={() => navigate('/my-payments')}>
            Payment history &amp; receipts <ChevronRight size={18} />
          </button>
        </section>
        <RentDates tenant={tenantData} payments={payments} roomHistory={dues.roomHistory && ledger}/>
        <SecurityDeposit tenant={tenantData}/>
        <section className="paper space-y-2">
          <h2 className="font-semibold">My stay</h2>
          {movedIn && <p className="entry text-sm"><span className="text-muted-foreground">Moved in</span>{new Date(movedIn).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}</p>}
          {tenantData.application_status === 'approved' && <p className="entry text-sm"><span className="text-muted-foreground">Application</span><span className="workspace-tag">Approved</span></p>}
          <button className="entry w-full text-sm" onClick={() => navigate('/my-complaints')}>
            <span className="text-muted-foreground">Complaints</span><span className="flex gap-1 items-center">{openComplaints} open <ChevronRight size={16} /></span>
          </button>
        </section>
        <details className="paper group">
          <summary className="entry cursor-pointer list-none font-semibold">
            Contact details <ChevronRight className="size-5 group-open:rotate-90" />
          </summary>
          <dl className="text-sm mt-4 space-y-3">
            {(['phone', 'email'] as const).map(key => (
              <div className="entry" key={key}>
                <dt className="capitalize text-muted-foreground">{key}</dt>
                <dd className="break-all text-right">{tenantData[key] || 'Not added'}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    );
  }

  return (
    <div className="px-5 pt-4 md:px-8 max-w-xl mx-auto space-y-5 animate-in fade-in duration-300">
      <div>
        <p className="text-sm text-muted-foreground">
          {tenantData.roomNumber ? `Room ${tenantData.roomNumber}` : 'Ashirwad PG'}
        </p>
        <h1 className="text-[30px] leading-tight font-semibold tracking-tight mt-0.5">Hi {displayFirst}</h1>
      </div>

      <section className="rounded-3xl sage p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-base font-medium">{owesEarlier ? 'Total rent due' : `${monthName} rent`}</p>
          {stillDue === 0 && rent > 0 ? (
            <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-lavender text-lavender-foreground">Paid</span>
          ) : waitingTotal > 0 ? (
            <span className="text-xs font-medium rounded-full px-2.5 py-1 bg-secondary text-muted-foreground">
              ₹{waitingTotal.toLocaleString('en-IN')} being checked
            </span>
          ) : null}
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{stillDue > 0 ? 'Still to pay' : 'Nothing to pay'}</p>
          <p className="text-[42px] tracking-tight leading-tight font-bold">
            ₹{stillDue.toLocaleString('en-IN')}
          </p>
          <RentDueLine owed={stillDue} tenant={tenantData} payments={payments} roomHistory={dues.roomHistory && ledger}/>
        </div>
        {unpaidMonths}
        {rent > 0 && (
          <>
            <div className="h-2 rounded-full bg-secondary overflow-hidden" aria-hidden="true">
              <div className="h-full bg-[var(--ring)] rounded-full" style={{ width: `${paidPct}%` }} />
            </div>
            <p className="text-sm text-muted-foreground">
              ₹{paidThisMonth.toLocaleString('en-IN')} of ₹{rent.toLocaleString('en-IN')} paid{owesEarlier ? ` for ${monthName}` : ''}
            </p>
          </>
        )}
        <Button className="w-full h-13 text-base" onClick={() => setPayOpen(true)}>
          I've paid, tell {OWNER_FIRST_NAME}
        </Button>
      </section>

      <SecurityDeposit tenant={tenantData}/>
      {claims.filter((c) => c.status !== 'approved').length > 0 && (
        <section className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Waiting for {OWNER_FIRST_NAME}</p>
          <div className="rounded-2xl border border-border bg-card px-4">
            {claims
              .filter((c) => c.status !== 'approved')
              .slice(0, 4)
              .map((c, i, arr) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-3 py-3.5 ${i < arr.length - 1 ? 'border-b border-border' : ''}`}
                >
                  <div className="min-w-0">
                    <p className="text-base">
                      {formatDay(c.created_at)} · {c.method === 'Bank Transfer' ? 'Bank' : c.method}
                    </p>
                    <p className={`text-xs ${c.status === 'rejected' ? 'text-destructive' : 'text-muted-foreground'}`}>
                      {c.status === 'rejected'
                        ? `Not accepted${c.reject_reason ? `: ${c.reject_reason}` : ''}`
                        : 'Being checked'}
                    </p>
                  </div>
                  <span className="text-base font-medium shrink-0">₹{Number(c.amount).toLocaleString('en-IN')}</span>
                </div>
              ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-muted-foreground">Recent payments</p>
          {payments.length > 3 && (
            <button type="button" onClick={() => navigate('/my-payments')} className="text-sm font-medium">
              See all
            </button>
          )}
        </div>
        {payments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-base text-muted-foreground">
            No payments yet
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card px-4">
            {payments.slice(0, 3).map((p, i, arr) => (
              <div
                key={p.id ?? i}
                className={`flex items-center justify-between gap-3 py-3.5 ${i < arr.length - 1 ? 'border-b border-border' : ''}`}
              >
                <div className="min-w-0">
                  <p className="text-base">
                    {formatDay(p.date)} · {p.method || 'UPI'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {p.type === 'Rent' ? `Rent${p.billing_month ? ` for ${formatMonth(p.billing_month)}` : ''}` : p.type}
                  </p>
                </div>
                <span className="text-base font-medium shrink-0">₹{Number(p.amount || 0).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <button
        type="button"
        onClick={() => navigate('/my-complaints')}
        className="w-full rounded-2xl bg-lavender-soft px-4 py-4 flex items-center justify-between gap-3 text-left"
      >
        <span className="text-base font-medium">
          {openComplaints > 0
            ? `${openComplaints} complaint${openComplaints > 1 ? 's' : ''} open`
            : 'Something broken in the room?'}
        </span>
        <span className="text-sm font-medium text-lavender-foreground flex items-center gap-1">
          {openComplaints > 0 ? 'View' : 'Report'} <ChevronRight className="size-4" />
        </span>
      </button>

      <button className="paper entry w-full font-medium" onClick={() => navigate('/my-profile')}>
        My profile <ChevronRight size={18} />
      </button>

      <TenantPaySheet
        open={payOpen}
        onOpenChange={setPayOpen}
        defaultAmount={stillDue > 0 ? stillDue : rent}
        defaultMonth={unpaid[0]?.month}
        onSent={(claim) => setClaims((prev) => [claim, ...prev])}
      />
    </div>
  );
};

function formatMonth(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long' });
}

export default TenantDashboard;
