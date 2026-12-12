import React, { useMemo, useState } from 'react';
import { Download, Loader2, Share2 } from 'lucide-react';
import {
  BottomSheet,
  BottomSheetBody,
  BottomSheetContent,
  BottomSheetFooter,
  BottomSheetHeader,
} from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Payment, RoomHistoryEntry, Tenant } from '../types';
import {
  buildPendingDuesReport,
  canSharePdf,
  localIsoDate,
  pendingDuesFileName,
  pendingDuesPdf,
  shareOrDownloadPdf,
} from '../lib/pendingDuesPdf';
import { formatBillingMonthShort } from '../lib/balances';
import { toast } from '../lib/toast';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenants: Tenant[];
  payments: Payment[];
  roomHistory: RoomHistoryEntry[];
  /** The month the dashboard is showing (YYYY-MM); the date starts on that month. */
  selectedMonth: string;
}

/** Last day of a YYYY-MM month, or today when that month is the current one. */
function defaultDateFor(month: string): string {
  const today = localIsoDate();
  if (!/^\d{4}-\d{2}$/.test(month) || month >= today.slice(0, 7)) return today;
  const [y, m] = month.split('-').map(Number);
  return localIsoDate(new Date(y, m, 0));
}

/** Pick a date and get a PDF of everyone who still owed rent then. */
const PendingDuesExportSheet: React.FC<Props> = ({ open, onOpenChange, tenants, payments, roomHistory, selectedMonth }) => {
  const [asOf, setAsOf] = useState(() => defaultDateFor(selectedMonth));
  const [busy, setBusy] = useState<'share' | 'download' | null>(null);
  const shareable = useMemo(() => canSharePdf(), []);
  const today = localIsoDate();

  React.useEffect(() => {
    if (open) setAsOf(defaultDateFor(selectedMonth));
  }, [open, selectedMonth]);

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(asOf);
  const report = useMemo(
    () => (validDate ? buildPendingDuesReport(tenants, payments, roomHistory, asOf) : null),
    [tenants, payments, roomHistory, asOf, validDate]
  );

  const make = async (mode: 'share' | 'download') => {
    if (!report) return;
    setBusy(mode);
    try {
      const doc = await pendingDuesPdf(report);
      const result = await shareOrDownloadPdf(doc, pendingDuesFileName(report.asOf), mode === 'share');
      if (result === 'downloaded') toast.success('PDF downloaded');
      if (result !== 'cancelled') onOpenChange(false);
    } catch (e) {
      console.error('Pending dues PDF failed:', e);
      toast.error('Could not make the PDF. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const monthLabel = report ? formatBillingMonthShort(report.month) : '';
  const fmt = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent className="workspace-sheet">
        <BottomSheetHeader
          eyebrow="Report preview" title="Pending rent PDF"
          description="Snapshot of unpaid rent on the selected date."
        />
        <BottomSheetBody>
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="dues-as-of">As of date</label>
            <Input
              id="dues-as-of"
              type="date"
              value={asOf}
              max={today}
              onChange={(e) => setAsOf(e.target.value)}
              className="h-12 text-base"
            />
            <p className="text-xs text-muted-foreground">
              Payments recorded after this date aren't counted.
            </p>
          </div>

          {report && (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4 space-y-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-muted-foreground">Tenants with dues</span>
                <span className="text-base font-semibold">{report.rows.length}</span>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-muted-foreground">{monthLabel} rent</span>
                <span className="text-base font-semibold font-mono">{fmt(report.currentTotal)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-muted-foreground">Earlier months</span>
                <span className="text-base font-semibold font-mono">{fmt(report.earlierTotal)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-3 pt-2 border-t border-border/60">
                <span className="text-sm font-semibold">Total pending</span>
                <span className="text-lg font-semibold font-mono text-destructive">{fmt(report.grandTotal)}</span>
              </div>
            </div>
          )}
          <p className="sand rounded-2xl p-4 text-sm">Contains resident balances. Share only with authorised recipients.</p>
        </BottomSheetBody>
        <BottomSheetFooter>
          <div className="flex gap-2">
            {shareable && (
              <Button
                type="button"
                className="flex-1 h-12 text-base gap-2"
                disabled={!report || busy !== null}
                onClick={() => make('share')}
              >
                {busy === 'share' ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />}
                Share PDF
              </Button>
            )}
            <Button
              type="button"
              variant={shareable ? 'outline' : 'default'}
              className="flex-1 h-12 text-base gap-2"
              disabled={!report || busy !== null}
              onClick={() => make('download')}
            >
              {busy === 'download' ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              Download PDF
            </Button>
          </div>
        </BottomSheetFooter>
      </BottomSheetContent>
    </BottomSheet>
  );
};

export default PendingDuesExportSheet;
