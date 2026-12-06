import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { subscribeToasts, dismissToast, ToastItem, ConfirmRequest } from '../../lib/toast';

const ICONS = {
  success: { Icon: CheckCircle2, cls: 'text-emerald-500' },
  error: { Icon: AlertCircle, cls: 'text-red-500' },
  info: { Icon: Info, cls: 'text-sky-500' },
} as const;

const ToastRow: React.FC<{ t: ToastItem }> = ({ t }) => {
  useEffect(() => {
    const timer = window.setTimeout(() => dismissToast(t.id), t.duration);
    return () => window.clearTimeout(timer);
  }, [t.id, t.duration]);
  const { Icon, cls } = ICONS[t.tone];
  return (
    <div
      role={t.tone === 'error' ? 'alert' : 'status'}
      className="pointer-events-auto w-full sm:w-[360px] flex items-start gap-3 rounded-2xl border border-border bg-popover/95 backdrop-blur-md px-4 py-3 shadow-lg animate-in fade-in slide-in-from-top-2 sm:slide-in-from-bottom-2 duration-200"
    >
      <Icon className={cn('size-5 shrink-0 mt-0.5', cls)} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground whitespace-pre-line break-words">{t.title}</p>
        {t.description && (
          <p className="text-xs text-muted-foreground mt-0.5 whitespace-pre-line break-words">{t.description}</p>
        )}
        {t.action && (
          <button
            type="button"
            onClick={() => {
              t.action!.onClick();
              dismissToast(t.id);
            }}
            className="mt-2 text-xs font-semibold text-primary hover:underline"
          >
            {t.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismissToast(t.id)}
        className="size-6 -mr-1 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary shrink-0"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
};

const ConfirmSheet: React.FC<{ c: ConfirmRequest }> = ({ c }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') c.resolve(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [c]);
  return (
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) c.resolve(false);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        className="w-full sm:max-w-sm bg-card rounded-t-[28px] sm:rounded-2xl border border-border shadow-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] animate-in slide-in-from-bottom-10 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-muted sm:hidden" />
        <p className="text-base font-semibold text-foreground">{c.title}</p>
        {c.description && <p className="text-sm text-muted-foreground mt-1.5">{c.description}</p>}
        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            onClick={() => c.resolve(false)}
            className="h-11 sm:h-9 px-4 rounded-xl bg-secondary text-foreground text-sm font-medium hover:bg-accent"
          >
            {c.cancelLabel}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => c.resolve(true)}
            className={cn(
              'h-11 sm:h-9 px-4 rounded-xl text-sm font-semibold',
              c.danger
                ? 'bg-destructive text-white hover:bg-destructive/90'
                : 'bg-primary text-primary-foreground hover:bg-primary/90'
            )}
          >
            {c.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

/** Mount once near the app root. */
const Toaster: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  useEffect(
    () =>
      subscribeToasts((s) => {
        setToasts(s.toasts);
        setConfirm(s.confirm);
      }),
    []
  );
  return (
    <>
      <div className="pointer-events-none fixed z-[100] inset-x-0 top-0 sm:top-auto sm:bottom-0 sm:left-auto flex flex-col items-center sm:items-end gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-5">
        {toasts.map((t) => (
          <ToastRow key={t.id} t={t} />
        ))}
      </div>
      {confirm && <ConfirmSheet key={confirm.id} c={confirm} />}
    </>
  );
};

export default Toaster;
