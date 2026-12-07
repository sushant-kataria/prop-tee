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

function promiseLine(promisedDate?: string | null): string {
  const iso = String(promisedDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Your rent is due.';
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (iso === today) return 'You had said you would pay your rent today.';
  const [y, m, d] = iso.split('-').map(Number);
  const label = new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `You had said you would pay your rent by ${label}.`;
}

/** The rent reminder the owner sends from his own WhatsApp. */
export function rentReminderText(opts: {
  name: string;
  room: string;
  amount: number;
  months: string;
  promisedDate?: string | null;
}): string {
  const first = (opts.name || '').trim().split(/\s+/)[0] || 'there';
  return [
    `Hi ${first}, a quick reminder from Ashirwad PG. ${promiseLine(opts.promisedDate)}`,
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

/** wa.me link that opens WhatsApp to this tenant with the reminder written, or '' with no usable number. */
export function rentReminderLink(phone: string | null | undefined, text: string): string {
  const to = whatsappNumber(phone);
  return to ? `https://wa.me/${to}?text=${encodeURIComponent(text)}` : '';
}
