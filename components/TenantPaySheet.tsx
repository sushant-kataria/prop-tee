import React, { useEffect, useState } from 'react';
import { CheckCircle2, ImagePlus, Loader2 } from 'lucide-react';
import { PaymentClaim } from '../types';
import { apiRequest } from '../lib/api';
import { compressFileWithStats, formatFileSize } from '../lib/files';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  BottomSheet,
  BottomSheetBody,
  BottomSheetContent,
  BottomSheetHeader,
} from '@/components/ui/bottom-sheet';
import { cn } from '@/lib/utils';
import { currentCycleMonth, cycleLabel } from '../lib/billing';

export const OWNER_FIRST_NAME = 'Sushant';

type Mode = 'Cash' | 'UPI' | 'Bank Transfer';
type GivenTo = 'owner' | 'caretaker';

interface TenantPaySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultAmount: number;
  /** The tenant's joining date: their rent months start on that day. */
  joinDate?: string | null;
  onSent?: (claim: PaymentClaim) => void;
}

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
  active,
  onClick,
  children,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      'flex-1 h-12 rounded-full text-base transition-colors',
      active ? 'bg-primary text-primary-foreground font-medium' : 'bg-secondary text-foreground'
    )}
  >
    {children}
  </button>
);

const TenantPaySheet: React.FC<TenantPaySheetProps> = ({ open, onOpenChange, defaultAmount, joinDate, onSent }) => {
  const currentMonth = () => currentCycleMonth({ joinDate });
  const [amount, setAmount] = useState<string>('');
  const [mode, setMode] = useState<Mode>('Cash');
  const [givenTo, setGivenTo] = useState<GivenTo>('owner');
  const [utr, setUtr] = useState('');
  const [billingMonth, setBillingMonth] = useState(currentMonth);
  const [screenshot, setScreenshot] = useState('');
  const [screenshotInfo, setScreenshotInfo] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setAmount(defaultAmount > 0 ? String(defaultAmount) : '');
      setMode('Cash');
      setGivenTo('owner');
      setUtr('');
      setBillingMonth(currentMonth());
      setScreenshot('');
      setScreenshotInfo('');
      setSent(false);
      setError('');
    }
  }, [open, defaultAmount, joinDate]);

  const pickScreenshot = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setCompressing(true);
    try {
      const res = await compressFileWithStats(file, { maxEdge: 1400, targetBytes: 400 * 1024 });
      if (!res.dataUrl.startsWith('data:image/')) {
        setError('Please choose a picture of the payment, like a phone screenshot.');
        return;
      }
      setScreenshot(res.dataUrl);
      setScreenshotInfo(`Screenshot added (${formatFileSize(res.compressedBytes)})`);
    } catch (err: any) {
      setError(err?.message || 'Could not read that picture. Try another one.');
    } finally {
      setCompressing(false);
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter the amount you paid.');
      return;
    }
    setError('');
    setSending(true);
    try {
      // Cash has no transaction ID, so the UTR field carries who took the cash.
      const note =
        mode === 'Cash'
          ? givenTo === 'caretaker'
            ? 'Given to caretaker'
            : `Given to ${OWNER_FIRST_NAME}`
          : utr.trim() || undefined;
      const res = await apiRequest<{ claim: PaymentClaim }>('/my/payments', {
        method: 'POST',
        body: JSON.stringify({
          amount: value,
          method: mode,
          billingMonth,
          utr: note,
          screenshot: screenshot || undefined,
        }),
      });
      setSent(true);
      if (res?.claim) onSent?.(res.claim);
    } catch (err: any) {
      setError(err?.message || 'Could not send it. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent>
        {sent ? (
          <>
            <BottomSheetHeader title="Sent" />
            <BottomSheetBody className="pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <div className="flex flex-col items-center text-center gap-3 py-4">
                <CheckCircle2 className="size-14 text-lavender-foreground" />
                <p className="text-lg font-semibold">{OWNER_FIRST_NAME} will check it</p>
                <p className="text-base text-muted-foreground max-w-xs">
                  It shows as paid once {OWNER_FIRST_NAME} checks it.
                </p>
              </div>
              <Button className="w-full h-14 text-base" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </BottomSheetBody>
          </>
        ) : (
          <>
            <BottomSheetHeader title={`Tell ${OWNER_FIRST_NAME} you paid`} />
            <BottomSheetBody className="pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <form onSubmit={send} className="space-y-5">
                <div className="space-y-2">
                  <label className="text-sm font-medium" htmlFor="pay-amount">Amount</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-semibold">₹</span>
                    <Input
                      id="pay-amount"
                      inputMode="numeric"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                      className="h-14 pl-10 text-2xl font-semibold"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium">How did you pay?</p>
                  <div className="flex gap-2">
                    <Chip active={mode === 'Cash'} onClick={() => setMode('Cash')}>Cash</Chip>
                    <Chip active={mode === 'UPI'} onClick={() => setMode('UPI')}>UPI</Chip>
                    <Chip active={mode === 'Bank Transfer'} onClick={() => setMode('Bank Transfer')}>Bank</Chip>
                  </div>
                </div>

                {mode === 'Cash' ? (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Who did you give it to?</p>
                    <div className="flex gap-2">
                      <Chip active={givenTo === 'owner'} onClick={() => setGivenTo('owner')}>{OWNER_FIRST_NAME}</Chip>
                      <Chip active={givenTo === 'caretaker'} onClick={() => setGivenTo('caretaker')}>Caretaker</Chip>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="text-sm font-medium" htmlFor="pay-utr">Transaction ID (optional)</label>
                    <Input
                      id="pay-utr"
                      value={utr}
                      onChange={(e) => setUtr(e.target.value)}
                      placeholder="From your UPI or bank app"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-sm font-medium" htmlFor="pay-month">Rent for</label>
                  <Input
                    id="pay-month"
                    type="month"
                    value={billingMonth}
                    onChange={(e) => setBillingMonth(e.target.value)}
                  />
                  {/^\d{4}-\d{2}$/.test(billingMonth) && (
                    <p className="text-sm text-muted-foreground">{cycleLabel({ joinDate }, billingMonth)}</p>
                  )}
                </div>

                <label className="flex items-center justify-center gap-2 h-14 rounded-xl border-[1.5px] border-dashed border-input text-base text-muted-foreground cursor-pointer">
                  {compressing ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
                  {screenshotInfo || 'Add a screenshot (optional)'}
                  <input
                    type="file"
                    accept="image/*,.heic,.heif"
                    className="sr-only"
                    onChange={(e) => pickScreenshot(e.target.files?.[0])}
                  />
                </label>

                {error && <p className="text-sm text-destructive">{error}</p>}

                <Button type="submit" className="w-full h-14 text-base" disabled={sending || compressing}>
                  {sending && <Loader2 className="size-5 animate-spin" />}
                  Send to {OWNER_FIRST_NAME}
                </Button>
                <p className="text-center text-sm text-muted-foreground">
                  It counts once {OWNER_FIRST_NAME} checks it.
                </p>
              </form>
            </BottomSheetBody>
          </>
        )}
      </BottomSheetContent>
    </BottomSheet>
  );
};

export default TenantPaySheet;
