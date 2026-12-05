import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LayoutGrid, Users, BedDouble, CreditCard } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '../context/AuthContext';

const OWNER_TABS = [
  { label: 'Overview', path: '/dashboard', icon: LayoutGrid },
  { label: 'Tenants', path: '/tenants', icon: Users },
  { label: 'Rooms', path: '/rooms', icon: BedDouble },
  { label: 'Payments', path: '/payments', icon: CreditCard },
];

const MobileTabBar: React.FC = () => {
  const location = useLocation();
  const { role } = useAuth();

  if (role !== 'owner') return null;

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-30 md:hidden pointer-events-none"
    >
      <div className="pointer-events-auto max-w-md mx-auto rounded-[28px] bg-card/92 dark:bg-card/95 backdrop-blur-xl border border-border/80 shadow-[0_10px_28px_rgba(17,18,22,0.10)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.65)] p-1.5 grid grid-cols-4 gap-1">
        {OWNER_TABS.map((tab) => {
          const isActive = location.pathname === tab.path;
          const Icon = tab.icon;
          return (
            <Link
              key={tab.path}
              to={tab.path}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-[22px] text-[11px] font-medium transition-colors duration-150 min-w-0',
                isActive
                  ? 'bg-[var(--lavender)] text-[var(--lavender-foreground)] font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="size-[18px] shrink-0" strokeWidth={isActive ? 2.2 : 1.8} />
              <span className="truncate max-w-full leading-tight">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};

export default MobileTabBar;
