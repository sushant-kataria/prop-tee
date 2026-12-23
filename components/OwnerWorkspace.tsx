import React, { useEffect, useState } from 'react';
import { BottomSheet, BottomSheetBody, BottomSheetContent, BottomSheetFooter, BottomSheetHeader } from './ui/bottom-sheet';
import { rupees } from './OwnerInsights';
import { feedback } from '../lib/feedback';
import type { Payment } from '../types';

export function Amount({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    let frame: number;
    const tick = (time: number) => {
      const t = Math.max(0, Math.min(1, (time - start) / 440));
      setDisplay(t === 1 ? value : Math.round(value * (1 - (1 - t) ** 4)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <><span aria-hidden="true">{rupees(display)}</span><span className="sr-only">{rupees(value)}</span></>;
}

export function Trend({ month, payments }: { month: string; payments: Payment[] }) {
  const [selected, select] = useState<number | null>(null);
  const data = React.useMemo(() => {
    const totals = new Map<string, number>();
    payments.forEach(p => {
      const key = p.billing_month || p.date?.slice(0,7);
      totals.set(key, (totals.get(key) || 0) + (Number(p.amount) || 0));
    });
    return Array.from({ length: 6 }, (_, i) => {
      const date = new Date(month + '-01T12:00:00');
      date.setMonth(date.getMonth() + i - 5);
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0');
      return { name: date.toLocaleString('en-IN',{month:'short'}), amount: totals.get(key) || 0 };
    });
  }, [month, payments]);
  const peak = Math.max(1,...data.map(d => d.amount));
  return <div className="paper trend">
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <b>Collections trend</b>
      <span aria-live="polite" className="kicker">{selected === null ? data[0].name + ' – ' + data[5].name : data[selected].name + ' · ' + rupees(data[selected].amount)}</span>
    </div>
    <div className="bars">
      {data.map((d, i) => <button type="button" key={i} aria-label={d.name + ' ' + rupees(d.amount)}
        aria-pressed={i === (selected ?? 5)} onClick={() => { feedback(); select(i === selected ? null : i); }}>
        <span style={{height: Math.max(2, d.amount / peak * 54)}} />{d.name}
      </button>)}
    </div>
  </div>;
}

type SheetProps = {
  tag: string; title: string; description: string; footer: React.ReactNode;
  children: React.ReactNode; open: boolean; close: () => void;
};
export function OwnerSheet({ tag, title, description, footer, children, open, close }: SheetProps) {
  return <BottomSheet open={open} onOpenChange={next => { if (!next) close(); }}>
    <BottomSheetContent className="workspace-sheet owner-drill" desktopMaxWidth="sm:max-w-xl"
      onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}>
      <BottomSheetHeader eyebrow={tag} title={title} description={description}/>
      <BottomSheetBody>{children}</BottomSheetBody>
      <BottomSheetFooter className="sheet-actions">{footer}</BottomSheetFooter>
    </BottomSheetContent>
  </BottomSheet>;
}

export function Entry({ title, detail, dates, amount, note, initial, onClick }: {
  title: string; detail: string; dates?: string; amount: string; note?: string; initial?: boolean; onClick?: () => void;
}) {
  const row = <>
    {initial && <span className="monogram">{title.charAt(0)}</span>}
    <span className="min-w-0 flex-1"><b className="block truncate">{title}</b><small>{detail}</small>{dates && <small className="block">{dates}</small>}</span>
    <span className="text-right"><b>{amount}</b>{note && <small>{note}</small>}</span>
  </>;
  return onClick ? <button type="button" className="entry w-full text-left" onClick={onClick}>{row}</button> : <div className="entry">{row}</div>;
}
