import React, { useState, useEffect } from 'react';
import { AlertCircle, ChevronRight } from 'lucide-react';
import { Tenant, Payment, Complaint, PaymentClaim } from '../types';
import { currentCycleMonth, cycleLabel, nextDueDate, shortDate } from '../lib/billing';
import TenantPaySheet, { OWNER_FIRST_NAME } from '../components/TenantPaySheet';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { insertPendingTenant } from '../lib/cloudTenants';
import { apiRequest } from '../lib/api';
import { PageSkeleton } from '@/components/ui/skeleton';

const TenantDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user: authUser, signOut } = useAuth();
  const [tenantData, setTenantData] = useState<Tenant | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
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

      let res = await apiRequest<{
        tenant: Tenant | null;
        payments: Payment[];
        complaints: Complaint[];
        claims?: PaymentClaim[];
      }>('/my/dashboard');

      if (!res?.tenant && authUser.email) {
        try {
          await insertPendingTenant({ id: authUser.id, email: authUser.email });
          res = await apiRequest<{
            tenant: Tenant | null;
            payments: Payment[];
            complaints: Complaint[];
            claims?: PaymentClaim[];
          }>('/my/dashboard');
        } catch (saveErr) {
          console.error('Could not save application:', saveErr);
        }
      }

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
      setPayments(res?.payments || []);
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
    const userEmail = authUser?.email || localStorage.getItem('pg_user_email');
    
    return (
      <div className="flex items-center justify-center min-h-screen p-4">
        <div className="bg-card p-6 sm:p-8 rounded-2xl shadow-xl border border-border text-center max-w-md w-full">
          <div className="w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8 text-destructive" />
          </div>
          <h2 className="text-xl font-semibold mb-2 text-foreground">We couldn't find your account</h2>
          <p className="text-base text-muted-foreground mb-6">
            No room is linked to <strong className="break-all text-foreground">{userEmail || 'this email'}</strong> yet.
            Ask {OWNER_FIRST_NAME} to add this email to your record, then try again.
          </p>
          <div className="flex flex-col gap-3">
            <button
              onClick={() => {
                void signOut();
              }}
              className="bg-primary text-primary-foreground px-6 py-2.5 rounded-lg hover:bg-primary/90 font-medium transition-colors text-sm"
            >
              Sign out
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

  // Their rent month runs from the day of the month they joined (joined 15 Sept: 15th to 14th).
  const thisMonth = currentCycleMonth(tenantData);
  const monthRange = cycleLabel(tenantData, thisMonth);
  const nextDue = nextDueDate(tenantData);
  const rent = Number(tenantData.rentAmount) || 0;
  const paidThisMonth = payments
    .filter((p) => p.type === 'Rent' && (p.billing_month || p.date?.substring(0, 7)) === thisMonth)
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const stillDue = Math.max(0, rent - paidThisMonth);
  const paidPct = rent > 0 ? Math.min(100, Math.round((paidThisMonth / rent) * 100)) : 0;
  const waiting = claims.filter((c) => c.status === 'pending');
  const waitingTotal = waiting.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  const openComplaints = complaints.filter((c) => c.status !== 'Resolved').length;
  const firstName = (tenantData.name || '').trim().split(/\s+/)[0] || 'there';
  const displayFirst = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase();

  const formatDay = (d?: string | null) =>
    d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';

  return (
    <div className="px-5 pt-6 pb-28 md:pb-12 md:px-8 max-w-xl mx-auto space-y-5 animate-in fade-in duration-300">
      <div>
        <p className="text-sm text-muted-foreground">
          {tenantData.roomNumber ? `Room ${tenantData.roomNumber}` : 'Ashirwad PG'}
        </p>
        <h1 className="text-[30px] leading-tight font-semibold tracking-tight mt-0.5">Hi {displayFirst}</h1>
      </div>

      <section className="rounded-3xl border border-border bg-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-medium">Rent for {monthRange}</p>
            {nextDue && <p className="text-xs text-muted-foreground mt-0.5">Next rent due {shortDate(nextDue)}</p>}
          </div>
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
          <p className={`text-[34px] leading-10 font-semibold ${stillDue > 0 ? 'text-amber-700 dark:text-amber-400' : ''}`}>
            ₹{stillDue.toLocaleString('en-IN')}
          </p>
        </div>
        {rent > 0 && (
          <>
            <div className="h-2 rounded-full bg-secondary overflow-hidden" aria-hidden="true">
              <div className="h-full bg-[var(--ring)] rounded-full" style={{ width: `${paidPct}%` }} />
            </div>
            <p className="text-sm text-muted-foreground">
              ₹{paidThisMonth.toLocaleString('en-IN')} of ₹{rent.toLocaleString('en-IN')} paid
            </p>
          </>
        )}
        <Button className="w-full h-13 text-base" onClick={() => setPayOpen(true)}>
          I've paid, tell {OWNER_FIRST_NAME}
        </Button>
      </section>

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

      <details className="rounded-2xl border border-border bg-card px-4 group">
        <summary className="py-3.5 text-base font-medium cursor-pointer list-none flex items-center justify-between">
          Your details
          <ChevronRight className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
        </summary>
        <div className="pb-4 space-y-3 text-base">
          {[
            ['Name', tenantData.name],
            ['Mobile', tenantData.phone],
            ['Email', tenantData.email],
            ['Moved in', tenantData.joinDate ? new Date(tenantData.joinDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''],
            ['Monthly rent', rent ? `₹${rent.toLocaleString('en-IN')}` : ''],
          ]
            .filter(([, v]) => v)
            .map(([label, value]) => (
              <div key={label as string} className="flex justify-between gap-4">
                <span className="text-muted-foreground">{label}</span>
                <span className="text-right break-all">{value}</span>
              </div>
            ))}
        </div>
      </details>

      <TenantPaySheet
        open={payOpen}
        onOpenChange={setPayOpen}
        defaultAmount={stillDue > 0 ? stillDue : rent}
        joinDate={tenantData.joinDate}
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
