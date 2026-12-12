import React from 'react';

export const rupees = (n: number) => '₹' + n.toLocaleString('en-IN');

export function Choices<T extends string>({label, options, value, onChange}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
}) {
  return <div role="group" aria-label={label} className="flex gap-1 rounded-2xl bg-secondary p-1 overflow-x-auto shrink-0">
    {options.map(option => (
      <button type="button" key={option} aria-pressed={option === value}
        onClick={() => onChange(option)}
        className="flex-1 whitespace-nowrap rounded-xl min-h-10 px-2 text-[13px] font-medium transition-colors aria-pressed:bg-card aria-pressed:shadow-sm">
        {option}
      </button>
    ))}
  </div>;
}

export function Capacity({label, used, total}: {label: string; used: number; total: number}) {
  return <div className="space-y-2">
    <div className="flex justify-between gap-2 text-sm">
      <span>{label} · {used}/{total}</span>
      <strong>{total ? Math.round(used * 100 / total) + '%' : '—'}</strong>
    </div>
    <progress aria-label={label} className="block w-full h-2 accent-emerald-700" max={total || 1} value={used} />
  </div>;
}

export function Breakdown({label, entries}: {label: string; entries: [string, number][]}) {
  const totals = new Map<string, number>();
  for (const [key, amount] of entries) totals.set(key, (totals.get(key) || 0) + Number(amount || 0));
  const sorted = [...totals].sort((a,b) => b[1] - a[1]);
  const total = sorted.reduce((sum, [, amount]) => sum + amount, 0);
  if (!sorted.length) return null;
  return <details className="rounded-2xl bg-card border border-border px-4">
    <summary className="cursor-pointer py-4 text-sm font-semibold">{label} · {sorted.length}</summary>
    {sorted.map(([key, amount]) => (
      <div key={key} className="pb-4">
        <div className="flex justify-between gap-3 mb-2 text-sm"><span>{key}</span><strong>{rupees(amount)}</strong></div>
        <div className="rounded-full bg-secondary h-1.5 overflow-hidden">
          <div className="h-full rounded-full bg-emerald-600" style={{width: total > 0 ? Math.max(0, amount / total * 100) + '%' : 0}} />
        </div>
      </div>
    ))}
  </details>;
}
