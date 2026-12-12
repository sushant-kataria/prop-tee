import AccountActions from './AccountActions';
import { feedback } from '../lib/feedback';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  Home,
  Users,
  BedDouble,
  CreditCard,
  BookOpen,
  Inbox,
  Receipt,
  FileWarning,
  Settings,
  Pin,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '../context/AuthContext';
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetBody,
} from '@/components/ui/bottom-sheet';

type Item = { key: string; label: string; path: string; icon: LucideIcon };

const ITEMS: Item[] = [
  { key: 'tenants', label: 'Tenants', path: '/tenants', icon: Users },
  { key: 'rooms', label: 'Rooms', path: '/rooms', icon: BedDouble },
  { key: 'payments', label: 'Payments', path: '/payments', icon: CreditCard },
  { key: 'register', label: 'Register', path: '/register', icon: BookOpen },
  { key: 'applications', label: 'Applications', path: '/applications', icon: Inbox },
  { key: 'expenses', label: 'Expenses', path: '/expenses', icon: Receipt },
  { key: 'complaints', label: 'Complaints', path: '/complaints', icon: FileWarning },
  { key: 'settings', label: 'Settings', path: '/settings', icon: Settings },
];

const HOME: Item = { key: 'home', label: 'Home', path: '/dashboard', icon: Home };
const DEFAULT_SLOTS = ['tenants', 'rooms', 'payments'];
const SLOTS_KEY = 'pg_tab_slots';

const readSlots = (): string[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(SLOTS_KEY) || 'null');
    if (
      Array.isArray(saved) &&
      saved.length === 3 &&
      new Set(saved).size === 3 &&
      saved.every((k) => ITEMS.some((i) => i.key === k))
    ) {
      return saved;
    }
  } catch {
    /* fall back to defaults */
  }
  return DEFAULT_SLOTS;
};

const byKey = (key: string) => ITEMS.find((i) => i.key === key)!;

const MobileTabBar: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { role } = useAuth();
  const [slots, setSlots] = useState<string[]>(readSlots);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pinFor, setPinFor] = useState<string | null>(null);
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);

  useEffect(() => {
    setMoreOpen(false);
    setPinFor(null);
  }, [location.pathname]);

  if (role !== 'owner') return null;

  const tabs = [HOME, ...slots.map(byKey)];
  const moreItems = ITEMS.filter((i) => !slots.includes(i.key));
  const moreActive = moreItems.some((i) => i.path === location.pathname);

  const pinTo = (slotIndex: number, key: string) => {
    const next = [...slots];
    next[slotIndex] = key;
    setSlots(next);
    localStorage.setItem(SLOTS_KEY, JSON.stringify(next));
    setPinFor(null);
  };

  const startHold = (key: string) => {
    held.current = false;
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      setPinFor(key);
      feedback();
    }, 450);
  };
  const endHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  const tabClass = (active: boolean) =>
    cn(
      'flex flex-col items-center justify-center gap-0.5 py-2 px-0 rounded-[22px] text-[11px] font-medium transition-colors duration-150 min-w-0 active:scale-95',
      active
        ? 'bg-[var(--lavender)] text-[var(--lavender-foreground)] font-semibold'
        : 'text-muted-foreground hover:text-foreground'
    );

  return (
    <>
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-30 pointer-events-none"
      >
        <div className="workspace-tabs pointer-events-auto max-w-md mx-auto rounded-[28px] bg-card/85 dark:bg-card/95 backdrop-blur-xl border border-border/80 shadow-[0_10px_28px_rgba(17,18,22,0.10)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.65)] p-1.5 grid grid-cols-5 gap-1">
          {tabs.map((tab) => {
            const isActive = location.pathname === tab.path;
            const Icon = tab.icon;
            return (
              <Link
                key={tab.key}
                to={tab.path}
                onClick={() => { if (!isActive) feedback(); }}
                aria-current={isActive ? 'page' : undefined}
                className={tabClass(isActive)}
              >
                <Icon className="size-[18px] shrink-0" strokeWidth={isActive ? 2.2 : 1.8} />
                <span className="truncate max-w-full leading-tight">{tab.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => { feedback(); setMoreOpen(true); }}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={tabClass(moreActive || moreOpen)}
          >
            <LayoutGrid className="size-[18px] shrink-0" strokeWidth={moreActive ? 2.2 : 1.8} />
            <span className="truncate max-w-full leading-tight">More</span>
          </button>
        </div>
      </nav>

      <BottomSheet
        open={moreOpen}
        onOpenChange={(open) => {
          setMoreOpen(open);
          if (!open) setPinFor(null);
        }}
      >
        <BottomSheetContent className="workspace-sheet">
          <BottomSheetHeader
            title={pinFor ? `Pin ${byKey(pinFor).label}` : 'More'}
            description={pinFor ? 'Choose which tab it replaces.' : 'Press and hold one to pin it to the tab bar.'}
          />
          <BottomSheetBody className="pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {pinFor ? (
              <div className="space-y-2">
                {slots.map((key, index) => {
                  const item = byKey(key);
                  const Icon = item.icon;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => pinTo(index, pinFor)}
                      className="w-full flex items-center gap-3 rounded-2xl bg-secondary px-4 py-3.5 text-left text-sm font-medium active:scale-[0.98] transition-transform"
                    >
                      <Icon className="size-5 text-muted-foreground" />
                      Replace {item.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setPinFor(null)}
                  className="w-full rounded-2xl px-4 py-3 text-sm text-muted-foreground"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {moreItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = location.pathname === item.path;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onPointerDown={() => startHold(item.key)}
                      onPointerUp={endHold}
                      onPointerLeave={endHold}
                      onPointerCancel={endHold}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setPinFor(item.key);
                      }}
                      onClick={() => {
                        if (held.current) {
                          held.current = false;
                          return;
                        }
                        navigate(item.path);
                      }}
                      className={cn(
                        'select-none [-webkit-touch-callout:none] flex flex-col items-start gap-3 rounded-2xl p-4 text-left transition-transform active:scale-[0.97]',
                        isActive
                          ? 'bg-[var(--lavender)] text-[var(--lavender-foreground)]'
                          : 'bg-secondary text-foreground'
                      )}
                    >
                      <Icon className="size-5" />
                      <span className="text-sm font-medium">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {!pinFor && slots.join() !== DEFAULT_SLOTS.join() && (
              <button
                type="button"
                onClick={() => {
                  setSlots(DEFAULT_SLOTS);
                  localStorage.removeItem(SLOTS_KEY);
                }}
                className="mt-3 w-full flex items-center justify-center gap-1.5 text-xs text-muted-foreground py-2"
              >
                <Pin className="size-3.5" /> Reset tab bar
              </button>
            )}
            {!pinFor && <AccountActions />}
          </BottomSheetBody>
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
};

export default MobileTabBar;
