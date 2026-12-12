import * as React from 'react';
import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onOpenChange,
  children,
}) => {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {children}
    </DialogPrimitive.Root>
  );
};

// Restrict drag gestures to the grabber so that lists and forms still scroll normally.
function SheetHandle() {
  const origin = React.useRef<number | null>(null);
  const dismiss = React.useRef<HTMLButtonElement>(null);
  const finish = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = origin.current;
    const sheet = event.currentTarget.parentElement;
    if (start === null || !sheet) return;
    origin.current = null;
    sheet.style.removeProperty('translate');
    if (event.type === 'pointerup' && event.clientY - start > 85) dismiss.current?.click();
  };
  return <div className="flex h-7 justify-center items-center sm:hidden shrink-0 touch-none" aria-hidden="true"
    onPointerDown={event => {
      if (!event.isPrimary) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      origin.current = event.clientY;
    }}
    onPointerMove={event => {
      if (origin.current === null || !event.currentTarget.parentElement || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      event.currentTarget.parentElement.style.translate = '0 ' + Math.max(0,event.clientY - origin.current) + 'px';
    }}
    onPointerCancel={finish} onPointerUp={finish}>
    <span className="w-10 h-1 rounded-full bg-muted-foreground/40" />
    <DialogPrimitive.Close ref={dismiss} type="button" hidden tabIndex={-1}/>
  </div>;
}

interface BottomSheetContentProps
  extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  desktopMaxWidth?: string;
}

export const BottomSheetContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  BottomSheetContentProps
>(({ className, children, desktopMaxWidth = 'sm:max-w-[460px]', ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="pg-sheet-overlay fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        'pg-sheet-content fixed z-50 flex flex-col bg-card text-card-foreground shadow-2xl outline-none border-t sm:border border-border/80',
        'inset-x-0 bottom-0 rounded-t-[28px] max-h-[92dvh]',
        'sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:w-[calc(100%-2rem)] sm:rounded-[28px] sm:max-h-[86dvh]',
        desktopMaxWidth,
        className
      )}
      {...props}
    >
      {className?.includes('workspace-sheet') ? <SheetHandle/> : (
      <div className="pt-2.5 pb-1 flex justify-center sm:hidden shrink-0" aria-hidden="true">
        <div className="w-10 h-1 rounded-full bg-border" />
      </div>)}
      {children}
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
));
BottomSheetContent.displayName = 'BottomSheetContent';

export const BottomSheetHeader: React.FC<{
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
}> = ({ eyebrow, title, description, className }) => (
  <div className={cn('sheet-head px-5 pt-2 sm:pt-5 pb-3 flex items-start justify-between gap-3 shrink-0', className)}>
    <div className="min-w-0">
      {eyebrow && (
        <p className="text-xs font-semibold text-muted-foreground truncate">
          {eyebrow}
        </p>
      )}
      <DialogPrimitive.Title className="text-[22px] sm:text-2xl font-semibold tracking-tight text-foreground leading-tight mt-0.5">
        {title}
      </DialogPrimitive.Title>
      {description ? (
        <DialogPrimitive.Description className="text-xs text-muted-foreground mt-0.5">
          {description}
        </DialogPrimitive.Description>
      ) : (
        <DialogPrimitive.Description className="sr-only">
          Sheet details
        </DialogPrimitive.Description>
      )}
    </div>
    <DialogPrimitive.Close
      type="button"
      aria-label="Close"
      className="size-9 rounded-full bg-secondary hover:bg-secondary/80 text-foreground flex items-center justify-center shrink-0 transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
    >
      <X className="size-4" />
    </DialogPrimitive.Close>
  </div>
);

export const BottomSheetBody: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div className={cn('flex-1 min-h-0 overflow-y-auto px-5 pb-4 space-y-4 overscroll-contain', className)}>
    {children}
  </div>
);

export const BottomSheetFooter: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div
    className={cn(
      'px-5 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] bg-card/95 backdrop-blur-sm border-t border-border/50 shrink-0',
      className
    )}
  >
    {children}
  </div>
);
