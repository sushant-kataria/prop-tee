import { formatBillingMonthShort, TenantBalanceSummary } from './balances';

/** Months that still have rent owing, oldest first, e.g. "Nov 2026 + Dec 2026". */
export function dueMonthsText(summary: TenantBalanceSummary, currentMonth: string): string {
  const months = summary.allMonthItems
    .filter((i) => i.remainingDue > 0)
    .map((i) => i.month)
    .sort();
  if (months.length === 0) months.push(currentMonth);
  return months.map(formatBillingMonthShort).join(' + ');
}

/** The tenant's 10-digit mobile with India's code in front, or '' when it isn't a usable number. */
export function whatsappNumber(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  const ten = digits.slice(-10);
  return ten.length === 10 ? `91${ten}` : '';
}

/**
 * The reminder sent on the day a tenant promised to pay. Keep this in step with the
 * WhatsApp template used by the rent-reminders function (see supabase/WHATSAPP_REMINDERS.md).
 */
export function promisedPayReminderText(opts: {
  name: string;
  room: string;
  amount: number;
  months: string;
}): string {
  const first = (opts.name || '').trim().split(/\s+/)[0] || 'there';
  return [
    `Hi ${first}, a quick reminder from Ashirwad PG. You had said you would pay your rent today.`,
    '',
    `Room: ${opts.room || 'N/A'}`,
    `Rent due: ₹${Math.round(opts.amount).toLocaleString('en-IN')} (${opts.months})`,
    '',
    'If you pay online, please send me the payment screenshot here. If you pay in cash, just send me a message once you have paid.',
    '',
    'Thanks,',
    'Sushant',
  ].join('\n');
}
