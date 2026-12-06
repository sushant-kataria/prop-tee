import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Home, CreditCard, MessageSquare, LogOut } from 'lucide-react';
import BrandMark from './BrandMark';
import ThemeToggle from './ThemeToggle';
import { useAuth } from '../context/AuthContext';
import { cn } from '@/lib/utils';

const TABS = [
  { path: '/my-dashboard', icon: Home, label: 'Home' },
  { path: '/my-payments', icon: CreditCard, label: 'Pay' },
  { path: '/my-complaints', icon: MessageSquare, label: 'Complaints' },
];

/** Phone-only top bar for the tenant side: brand, theme and sign out. */
export const TenantTopBar: React.FC = () => {
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error('Error logging out:', error);
      localStorage.removeItem('pg_user_email');
      localStorage.removeItem('pg_user_role');
      navigate('/login');
    }
  };

  return (
    <header className="lg:hidden sticky top-0 z-20 bg-background/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
      <div className="flex items-center justify-between px-4 h-14">
        <div className="flex items-center gap-1.5 min-w-0">
          <BrandMark className="size-9" />
          <span className="text-[15px] font-semibold tracking-tight truncate">Ashirwad PG</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle size={26} />
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="size-10 rounded-full bg-card border border-border/80 shadow-xs flex items-center justify-center text-foreground active:scale-95 transition-transform"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </header>
  );
};

/** Phone-only bottom tab bar for the tenant side, matching the owner's. */
const TenantTabBar: React.FC = () => (
  <nav
    aria-label="Tenant navigation"
    className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-30 lg:hidden pointer-events-none"
  >
    <div className="pointer-events-auto max-w-sm mx-auto rounded-[28px] bg-card/92 dark:bg-card/95 backdrop-blur-xl border border-border/80 shadow-[0_10px_28px_rgba(17,18,22,0.10)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.65)] p-1.5 grid grid-cols-3 gap-1">
      {TABS.map((tab) => (
        <NavLink
          key={tab.path}
          to={tab.path}
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-[22px] text-[11px] font-medium transition-colors duration-150 active:scale-95',
              isActive
                ? 'bg-[var(--lavender)] text-[var(--lavender-foreground)] font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            )
          }
        >
          {({ isActive }) => (
            <>
              <tab.icon className="size-[18px] shrink-0" strokeWidth={isActive ? 2.2 : 1.8} />
              <span className="truncate max-w-full leading-tight">{tab.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </div>
  </nav>
);

export default TenantTabBar;
