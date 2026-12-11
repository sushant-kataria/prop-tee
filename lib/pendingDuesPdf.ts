import type { jsPDF } from 'jspdf';
import { Payment, RoomHistoryEntry, Tenant } from '../types';
import { computeTenantBalanceSummary, formatBillingMonthShort } from './balances';

export interface PendingDueRow {
  tenant: Tenant;
  room: string;
  name: string;
  phone: string;
  promisedDate: string | null;
  currentDue: number;
  earlier: { month: string; label: string; due: number }[];
  earlierTotal: number;
  total: number;
}

export interface PendingDuesReport {
  asOf: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  rows: PendingDueRow[];
  currentTotal: number;
  earlierTotal: number;
  grandTotal: number;
}

/** Today as YYYY-MM-DD in the device's own time zone. */
export function localIsoDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function roomSortKey(room: string): [number, string] {
  const n = parseInt(room, 10);
  return [Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER, room];
}

/**
 * Everyone who still owed rent on `asOf` (YYYY-MM-DD): rent for that date's month and any
 * earlier months, counting only payments recorded on or before that date.
 */
export function buildPendingDuesReport(
  tenants: Tenant[],
  payments: Payment[],
  roomHistory: RoomHistoryEntry[],
  asOf: string
): PendingDuesReport {
  const month = asOf.slice(0, 7);
  const paidByThen = payments.filter((p) => !p.date || String(p.date).slice(0, 10) <= asOf);

  const rows: PendingDueRow[] = tenants
    .filter((t) => t.status !== 'Left')
    .filter((t) => {
      const joined = String(t.joinDate || t.moveInDate || '').slice(0, 10);
      return !/^\d{4}-\d{2}-\d{2}$/.test(joined) || joined <= asOf;
    })
    .map((t) => {
      const s = computeTenantBalanceSummary(t, month, paidByThen, roomHistory);
      const earlier = [...s.previousDueItems]
        .sort((a, b) => a.month.localeCompare(b.month))
        .map((i) => ({ month: i.month, label: i.monthLabel, due: i.remainingDue }));
      return {
        tenant: t,
        room: String(t.roomNumber || ''),
        name: t.name || 'Unknown',
        phone: String(t.phone || ''),
        promisedDate: t.followup_date ? String(t.followup_date).slice(0, 10) : null,
        currentDue: s.currentMonthBalance,
        earlier,
        earlierTotal: s.previousPendingTotal,
        total: s.totalPending,
      };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => {
      const [an, as] = roomSortKey(a.room);
      const [bn, bs] = roomSortKey(b.room);
      return an - bn || as.localeCompare(bs) || a.name.localeCompare(b.name);
    });

  const currentTotal = rows.reduce((s, r) => s + r.currentDue, 0);
  const earlierTotal = rows.reduce((s, r) => s + r.earlierTotal, 0);
  return { asOf, month, rows, currentTotal, earlierTotal, grandTotal: currentTotal + earlierTotal };
}

/** "Rs. 4,500" (the PDF's built-in font has no rupee sign). */
function rs(n: number): string {
  return `Rs. ${Math.round(n).toLocaleString('en-IN')}`;
}

function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function pendingDuesFileName(asOf: string): string {
  return `Ashirwad-PG-pending-rent-${asOf}.pdf`;
}

/** A clean A4 list of who owes what on that date. */
export async function pendingDuesPdf(report: PendingDuesReport): Promise<jsPDF> {
  const { jsPDF: JsPDF } = await import('jspdf');
  await import('jspdf-autotable');
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const green: [number, number, number] = [31, 122, 77];
  const monthLabel = formatBillingMonthShort(report.month);

  // Title block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(20, 20, 20);
  doc.text('Ashirwad PG', margin, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text(`Pending rent as of ${longDate(report.asOf)}`, margin, 25);
  doc.setFontSize(8.5);
  doc.setTextColor(110, 110, 110);
  doc.text(
    `Made on ${new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}. Payments recorded after this date are not counted.`,
    margin,
    30.5
  );

  // Summary strip
  const boxY = 35;
  const boxH = 16;
  const gap = 3;
  const boxW = (pageW - margin * 2 - gap * 3) / 4;
  const stats: [string, string][] = [
    ['Tenants with dues', String(report.rows.length)],
    [`${monthLabel} rent due`, rs(report.currentTotal)],
    ['Earlier months due', rs(report.earlierTotal)],
    ['Total pending', rs(report.grandTotal)],
  ];
  stats.forEach(([label, value], i) => {
    const x = margin + i * (boxW + gap);
    const last = i === stats.length - 1;
    doc.setDrawColor(225, 225, 220);
    if (last) doc.setFillColor(232, 244, 236);
    else doc.setFillColor(247, 246, 242);
    doc.roundedRect(x, boxY, boxW, boxH, 2, 2, 'FD');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 110);
    doc.text(label, x + 3, boxY + 5.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    if (last) doc.setTextColor(...green);
    else doc.setTextColor(20, 20, 20);
    doc.text(value, x + 3, boxY + 12);
    doc.setFont('helvetica', 'normal');
  });

  if (report.rows.length === 0) {
    doc.setFontSize(11);
    doc.setTextColor(40, 40, 40);
    doc.text(`Nobody owed rent on ${longDate(report.asOf)}.`, margin, boxY + boxH + 12);
    return doc;
  }

  const body = report.rows.map((r, i) => [
    String(i + 1),
    r.room || '-',
    r.promisedDate ? `${r.name}\nPromised by ${shortDate(r.promisedDate)}` : r.name,
    r.phone || '-',
    r.currentDue > 0 ? rs(r.currentDue) : '-',
    r.earlier.length > 0 ? r.earlier.map((e) => `${e.label}: ${rs(e.due)}`).join('\n') : '-',
    rs(r.total),
  ]);

  (doc as any).autoTable({
    startY: boxY + boxH + 6,
    margin: { left: margin, right: margin },
    head: [['#', 'Room', 'Tenant', 'Mobile', `${monthLabel}`, 'Earlier months', 'Total due']],
    body,
    foot: [['', '', 'Total', '', rs(report.currentTotal), rs(report.earlierTotal), rs(report.grandTotal)]],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2,
      textColor: [30, 30, 30],
      lineColor: [225, 225, 220],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: { fillColor: green, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [232, 244, 236], textColor: [20, 20, 20], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 245] },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center', textColor: [130, 130, 130] },
      1: { cellWidth: 14, fontStyle: 'bold' },
      2: { cellWidth: 44 },
      3: { cellWidth: 25 },
      4: { cellWidth: 23, halign: 'right' },
      5: { cellWidth: 'auto' },
      6: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
    },
    didDrawPage: () => {
      const pageH = doc.internal.pageSize.getHeight();
      const page = (doc as any).internal.getCurrentPageInfo().pageNumber;
      doc.setFontSize(7.5);
      doc.setTextColor(140, 140, 140);
      doc.text(`Ashirwad PG - Pending rent as of ${longDate(report.asOf)}`, margin, pageH - 8);
      doc.text(`Page ${page}`, pageW - margin, pageH - 8, { align: 'right' });
    },
  });

  return doc;
}

/**
 * Shares the PDF through the phone's share sheet (WhatsApp, etc.) when the browser can,
 * otherwise downloads it. Returns 'shared', 'downloaded' or 'cancelled'.
 */
export async function shareOrDownloadPdf(doc: jsPDF, fileName: string, preferShare: boolean): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = doc.output('blob');
  if (preferShare) {
    const file = new File([blob], fileName, { type: 'application/pdf' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: fileName });
        return 'shared';
      } catch (e: any) {
        if (e?.name === 'AbortError') return 'cancelled';
        // fall through to download
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}

/** True when this browser can hand a PDF file to the phone's share sheet. */
export function canSharePdf(): boolean {
  try {
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (!nav.share || !nav.canShare) return false;
    const file = new File([new Blob(['x'], { type: 'application/pdf' })], 'x.pdf', { type: 'application/pdf' });
    return nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}
