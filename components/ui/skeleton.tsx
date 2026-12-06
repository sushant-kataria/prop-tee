import React from 'react';
import { cn } from '@/lib/utils';

/** Grey placeholder block that gently pulses while content loads. */
export const Skeleton: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div aria-hidden className={cn('animate-pulse rounded-lg bg-muted/80', className)} {...props} />
);

/** Placeholder rows shaped like the app's list rows (avatar, two lines, a pill). */
export const ListRowsSkeleton: React.FC<{ rows?: number }> = ({ rows = 6 }) => (
  <div role="status" aria-label="Loading">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center gap-3 px-4 py-3.5 border-b border-border/70 last:border-b-0">
        <Skeleton className="size-10 rounded-full shrink-0" />
        <div className="flex-1 min-w-0 space-y-2">
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
        <Skeleton className="h-6 w-16 rounded-full shrink-0" />
      </div>
    ))}
  </div>
);

/** Placeholder for a whole page: title, a row of cards, then a list. */
export const PageSkeleton: React.FC<{ cards?: number; rows?: number }> = ({ cards = 4, rows = 5 }) => (
  <div role="status" aria-label="Loading" className="space-y-6 pb-28 md:pb-12">
    <div className="space-y-2">
      <Skeleton className="h-7 w-44" />
      <Skeleton className="h-3.5 w-56" />
    </div>
    <Skeleton className="h-11 w-full rounded-2xl" />
    {cards > 0 && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="rounded-xl border border-border bg-card p-3 sm:p-5 space-y-2.5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-2.5 w-16" />
          </div>
        ))}
      </div>
    )}
    <div className="rounded-[28px] bg-card border border-border/70 overflow-hidden">
      <ListRowsSkeleton rows={rows} />
    </div>
  </div>
);
