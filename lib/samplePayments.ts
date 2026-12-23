// Preview only: made-up tenant. Never merge.
export function sample() {
  const s = new URLSearchParams(location.search).get('s') || 'owed';
  const pay = (id: number, m: string, date: string, method: string) =>
    ({ id, tenantId: 1, billing_month: m, amount: 4500, date, type: 'Rent', method });
  const history = [pay(3, '2026-10', '2026-10-04', 'UPI'), pay(2, '2026-09', '2026-09-03', 'Cash'),
    { ...pay(1, '2026-09', '2026-09-01', 'Cash'), type: 'Security Deposit' }];
  const payments = s === 'none' ? [] : s === 'paid'
    ? [pay(5, '2026-12', '2026-12-03', 'UPI'), pay(4, '2026-11', '2026-11-05', 'Bank Transfer'), ...history] : history;
  const claims = s !== 'waiting' ? [] : [
    { id: 1, tenant_id: 1, status: 'pending', amount: 4500, billing_month: '2026-11', method: 'UPI', created_at: '2026-12-22T10:00:00Z' },
    { id: 2, tenant_id: 1, status: 'rejected', reject_reason: 'Payment not received', amount: 2000, billing_month: '2026-11', method: 'Cash', created_at: '2026-12-10T10:00:00Z' }];
  return { tenant: { id: 1, name: 'Rohan Sample', roomNumber: '204', rentAmount: 4500, status: 'Active', joinDate: s === 'none' ? '2026-12-01' : '2026-09-01' },
    monthBilled: true, complaints: [], claims, payments,
    roomHistory: (s === 'none' ? ['2026-12'] : ['2026-09', '2026-10', '2026-11', '2026-12']).map((billing_month, i) =>
      ({ id: i, room_number: '204', tenant_id: 1, tenant_name: 'Rohan Sample', billing_month, event_type: 'Stay', monthly_rent: 4500 })) };
}
