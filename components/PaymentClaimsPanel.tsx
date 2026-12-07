import React, { useState } from 'react';
import { Check, Image as ImageIcon, Loader2, X } from 'lucide-react';
import { PaymentClaim } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';
import { Button } from '@/components/ui/button';
import DocumentPreviewModal from './DocumentPreviewModal';
import { confirmDialog } from '../lib/toast';

interface PaymentClaimsPanelProps {
  claims: PaymentClaim[];
  /** Called after a claim is approved or rejected so the parent can reload. */
  onChanged?: () => void;
  /** Show the tenant's name and room on each row (for the dashboard list). */
  showTenant?: boolean;
  onOpenTenant?: (tenantId: number) => void;
  title?: string;
}

function monthLabel(bm: string) {
  if (!/^\d{4}-\d{2}$/.test(bm)) return bm;
  const [y, m] = bm.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

/**
 * Lists tenants' "I've paid" reports. Pending ones can be checked against the screenshot,
 * then approved (which records the payment) or rejected with a reason the tenant sees.
 */
const PaymentClaimsPanel: React.FC<PaymentClaimsPanelProps> = ({
  claims,
  onChanged,
  showTenant = false,
  onOpenTenant,
  title = 'Payments to check',
}) => {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(null);

  const pending = claims.filter((c) => c.status === 'pending');
  const decided = claims.filter((c) => c.status !== 'pending').slice(0, 5);

  if (claims.length === 0) return null;

  const viewScreenshot = async (claim: PaymentClaim) => {
    setError('');
    setBusyId(claim.id);
    try {
      const res = await apiRequest<{ url: string }>(`/admin/payment-claims/${claim.id}/screenshot`);
      if (res?.url) {
        setPreview({
          url: res.url,
          title: `${claim.tenant_name || 'Tenant'}: ₹${Number(claim.amount).toLocaleString('en-IN')}`,
        });
      }
    } catch (err: any) {
      setError(err?.message || 'Could not open the screenshot.');
    } finally {
      setBusyId(null);
    }
  };

  const decide = async (claim: PaymentClaim, decision: 'approve' | 'reject') => {
    setError('');
    let reason = '';
    if (decision === 'reject') {
      const input = window.prompt(
        'Why are you rejecting this payment? The tenant will see this.',
        'Payment not received'
      );
      if (input === null) return;
      reason = input.trim();
    } else if (
      !(await confirmDialog(
        `Approve ₹${Number(claim.amount).toLocaleString('en-IN')} for ${monthLabel(claim.billing_month)}?`,
        { description: 'This records it as rent paid.', confirmLabel: 'Approve' }
      ))
    ) {
      return;
    }
    setBusyId(claim.id);
    try {
      await apiRequest(`/admin/payment-claims/${claim.id}/${decision}`, {
        method: 'POST',
        body: JSON.stringify(decision === 'reject' ? { reason } : {}),
      });
      invalidateTables('payment_claims', 'payments', 'tenants');
      onChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Could not update this payment.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2.5">
      <h4 className="text-xs font-semibold text-muted-foreground">
        {title} {pending.length > 0 && `(${pending.length})`}
      </h4>

      {error && <p className="text-xs text-destructive">{error}</p>}

      {pending.length === 0 && (
        <p className="text-xs text-muted-foreground">Nothing waiting for your check.</p>
      )}

      {pending.map((claim) => (
        <div
          key={claim.id}
          className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              ₹{Number(claim.amount).toLocaleString('en-IN')}{' '}
              <span className="font-normal text-muted-foreground">for {monthLabel(claim.billing_month)}</span>
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {showTenant && (
                <button
                  type="button"
                  className="underline underline-offset-2 mr-1"
                  onClick={() => onOpenTenant?.(claim.tenant_id)}
                >
                  {claim.tenant_name || 'Tenant'}
                  {claim.room_number ? ` (Room ${claim.room_number})` : ''}
                </button>
              )}
              {claim.method}
              {claim.utr ? (claim.utr.startsWith('Given to') ? ` · ${claim.utr}` : ` · UTR ${claim.utr}`) : ''} · sent{' '}
              {new Date(claim.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {claim.screenshot_path && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1"
                disabled={busyId === claim.id}
                onClick={() => viewScreenshot(claim)}
              >
                <ImageIcon className="size-3.5" /> Screenshot
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs gap-1"
              disabled={busyId === claim.id}
              onClick={() => decide(claim, 'approve')}
            >
              {busyId === claim.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
              Approve
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 text-xs gap-1 text-destructive"
              disabled={busyId === claim.id}
              onClick={() => decide(claim, 'reject')}
            >
              <X className="size-3.5" /> Reject
            </Button>
          </div>
        </div>
      ))}

      {!showTenant && decided.length > 0 && (
        <div className="space-y-1 pt-1">
          {decided.map((claim) => (
            <p key={claim.id} className="text-xs text-muted-foreground">
              ₹{Number(claim.amount).toLocaleString('en-IN')} for {monthLabel(claim.billing_month)}:{' '}
              <span className={claim.status === 'approved' ? 'text-emerald-600' : 'text-destructive'}>
                {claim.status === 'approved' ? 'approved' : `rejected${claim.reject_reason ? ` (${claim.reject_reason})` : ''}`}
              </span>
            </p>
          ))}
        </div>
      )}

      {preview && (
        <DocumentPreviewModal url={preview.url} title={preview.title} onClose={() => setPreview(null)} />
      )}
    </div>
  );
};

export default PaymentClaimsPanel;
