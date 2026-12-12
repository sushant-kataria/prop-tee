import { useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2000, i, 1).toLocaleString('en-IN', { month: 'long' })
);

type Props = {
  value: string;
  max: string;
  onChange: (month: string) => void;
};

export default function BillingMonthPicker({ value, max, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(Number(value.slice(0, 4)));
  const label = months[Number(value.slice(5)) - 1];
  const choose = (month: string) => {
    onChange(month);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={next => {
      if (next) setYear(Number(value.slice(0, 4)));
      setOpen(next);
    }}>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline"
          aria-label={`Select billing month, ${label} ${value.slice(0, 4)}`}
          className="px-2.5 sm:px-3 text-xs font-semibold gap-1.5 bg-card border-border">
          <Calendar className="size-3.5 text-muted-foreground" />
          <span>{label.slice(0, 3)} {value.slice(0, 4)}</span>
          <ChevronDown className="size-3 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Billing month" collisionPadding={12}
        className="workspace-sheet w-72 max-h-[var(--radix-popover-content-available-height)] overflow-y-auto max-w-[calc(100vw-24px)] rounded-3xl p-3">
        <div className="flex items-center justify-between mb-2">
          <Button type="button" variant="ghost" size="icon" aria-label="Previous year"
            disabled={year <= 1000} onClick={() => setYear(year - 1)}><ChevronLeft /></Button>
          <strong aria-live="polite">{year}</strong>
          <Button type="button" variant="ghost" size="icon" aria-label="Next year"
            disabled={year >= Number(max.slice(0, 4))} onClick={() => setYear(year + 1)}><ChevronRight /></Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {months.map((name, index) => {
            const month = year + '-' + String(index + 1).padStart(2, '0');
            return (
              <Button key={name} type="button" className="h-11 rounded-xl"
                variant={month === value ? 'default' : 'ghost'}
                aria-label={name + ' ' + year} aria-pressed={month === value}
                disabled={month > max} onClick={() => choose(month)}>
                {name.slice(0, 3)}
              </Button>
            );
          })}
        </div>
        <Button type="button" variant="secondary" className="mt-2 w-full rounded-xl"
          onClick={() => choose(max)}>This month</Button>
      </PopoverContent>
    </Popover>
  );
}
