/**
 * Tiny in-app toast + confirm, replacing the browser's alert() and confirm()
 * pop-ups. No dependency: a module store that <Toaster /> subscribes to.
 */
export type ToastTone = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
  action?: ToastAction;
  duration: number;
}

export interface ConfirmRequest {
  id: number;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
}

type State = { toasts: ToastItem[]; confirm: ConfirmRequest | null };
type Listener = (s: State) => void;

let state: State = { toasts: [], confirm: null };
const listeners = new Set<Listener>();
let nextId = 1;

const emit = () => listeners.forEach((l) => l(state));

export function subscribeToasts(l: Listener) {
  listeners.add(l);
  l(state);
  return () => {
    listeners.delete(l);
  };
}

export function dismissToast(id: number) {
  state = { ...state, toasts: state.toasts.filter((t) => t.id !== id) };
  emit();
}

const ERROR_HINT = /(fail|error|could ?n[o']t|cannot|can't|invalid|missing|restricted|not allowed|must)/i;

type ToastOptions = { description?: string; action?: ToastAction; duration?: number };

function push(tone: ToastTone, title: string, opts: ToastOptions = {}) {
  const clean = String(title ?? '').replace(/^[✅❌⚠️\s]+/u, '').trim() || 'Done';
  const item: ToastItem = {
    id: nextId++,
    tone,
    title: clean,
    description: opts.description,
    action: opts.action,
    duration: opts.duration ?? (opts.action ? 8000 : tone === 'error' ? 5000 : 3000),
  };
  state = { ...state, toasts: [...state.toasts.slice(-2), item] };
  emit();
  return item.id;
}

/** Shows a short message. Guesses error vs info from the wording when no tone is given. */
export function toast(message: string, opts?: ToastOptions) {
  return push(ERROR_HINT.test(message) ? 'error' : 'info', message, opts);
}
toast.success = (message: string, opts?: ToastOptions) => push('success', message, opts);
toast.error = (message: string, opts?: ToastOptions) => push('error', message, opts);
toast.info = (message: string, opts?: ToastOptions) => push('info', message, opts);

/** In-app replacement for window.confirm(). Resolves true when the user confirms. */
export function confirmDialog(
  title: string,
  opts: { description?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean } = {}
): Promise<boolean> {
  return new Promise((resolve) => {
    if (state.confirm) state.confirm.resolve(false);
    state = {
      ...state,
      confirm: {
        id: nextId++,
        title,
        description: opts.description,
        confirmLabel: opts.confirmLabel ?? 'Confirm',
        cancelLabel: opts.cancelLabel ?? 'Cancel',
        danger: Boolean(opts.danger),
        resolve: (ok: boolean) => {
          state = { ...state, confirm: null };
          emit();
          resolve(ok);
        },
      },
    };
    emit();
  });
}
