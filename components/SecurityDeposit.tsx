import React, { useState } from 'react';
import type { Tenant } from '../types';
import { apiRequest, invalidateTables } from '../lib/api';

export function DepositMethod({ value, onChange, refund = false }: {
  value: string; onChange: (method: string) => void; refund?: boolean;
}) {
  return <label className="block space-y-2 rounded-xl bg-secondary p-3 text-sm">
    <strong>{refund ? 'How did you return ₹2,000?' : 'Refundable security deposit · ₹2,000'}</strong>
    <span className="block text-xs">{refund ? 'Record only after returning the full amount. This does not send money.' :
      'Required once at joining, separate from rent. Confirm only after receiving the full amount.'}</span>
    <select required className="w-full rounded-lg border border-border bg-background p-3 text-foreground" value={value}
      onChange={event => onChange(event.target.value)}>
      <option value="">{refund ? 'Select refund method' : 'Select payment method'}</option>
      {['Cash','UPI','Bank transfer'].map(m => <option key={m} value={m}>{refund ? 'Returned' : 'Received'} by {m}</option>)}
    </select>
  </label>;
}

const day = (s: string) => new Date(s).toLocaleDateString('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric'
});

export function SecurityDeposit({ tenant, onUpdated }: { tenant: Tenant; onUpdated?: (t: Tenant) => void }) {
  const [method, setMethod] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (tenant.deposit_amount == null) return null;
  if (!tenant.deposit_amount) return <p className="text-sm text-muted-foreground">No security deposit recorded</p>;
  const due = tenant.status === 'Left' && !tenant.deposit_refunded_at;
  async function record() {
    if (!due || !method || busy || !onUpdated) return;
    setBusy(true);
    setError('');
    try {
      const result = await apiRequest<{ tenant: Tenant }>(`/admin/tenants/${tenant.id}/deposit-refund`, {
        method: 'POST', body: JSON.stringify({ method })
      });
      onUpdated(result.tenant);
      invalidateTables('tenants','applications');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the refund.');
    } finally { setBusy(false); }
  }
  return <section className="paper space-y-2 text-sm" aria-label="Security deposit">
    <div className="flex justify-between gap-2 font-semibold"><span>Security deposit</span><span>₹2,000</span></div>
    <p className="font-medium">{tenant.deposit_refunded_at ? 'Refunded in full' : due ? 'Refund due' : 'Held · Refundable at move-out'}</p>
    {tenant.deposit_received_at && <p>Received {day(tenant.deposit_received_at)} · {tenant.deposit_method}</p>}
    {tenant.deposit_refunded_at && <p>Returned {day(tenant.deposit_refunded_at)} · {tenant.deposit_refund_method}</p>}
    {due && onUpdated && <>
      <DepositMethod refund value={method} onChange={setMethod}/>
      <button type="button" className="w-full rounded-xl bg-primary p-3 text-primary-foreground disabled:opacity-50"
        disabled={busy || !method} onClick={record}>{busy ? 'Saving…' : 'Confirm ₹2,000 already returned'}</button>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </>}
  </section>;
}
