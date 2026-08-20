import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CreditCard,
  MessageSquare,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import BrandMark from './BrandMark';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from './ThemeToggle';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const TenantSidebar: React.FC = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const tenantName = localStorage.getItem('pg_tenant_name') || user?.email || 'Tenant';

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

  const menuItems = [
    { path: '/my-dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { path: '/my-payments', icon: CreditCard, label: 'Payments' },
    { path: '/my-complaints', icon: MessageSquare, label: 'Complaints' },
  ];

  return (
    <>
      <div className="lg:hidden fixed top-4 left-4 right-4 z-50 flex items-center justify-between">
        <Button
          variant="outline"
          size="icon"
          onClick={() => setIsMobileOpen(!isMobileOpen)}
          aria-label="Toggle menu"
        >
          {isMobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </Button>
        <ThemeToggle />
      </div>

      <aside
        className={cn(
          'fixed lg:static inset-y-0 left-0 z-40 w-72 bg-card border-r border-border transition-transform duration-300 ease-in-out',
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        <div className="flex flex-col h-full">
          <div className="p-6 border-b border-border">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <BrandMark className="size-[3.75rem]" />
                <h2 className="text-lg font-bold">Tenant Portal</h2>
              </div>
              <ThemeToggle className="hidden lg:inline-flex" />
            </div>
            <div className="bg-secondary rounded-lg p-2.5 mt-3">
              <p className="text-xs text-muted-foreground">Signed in as</p>
              <p className="text-sm font-medium truncate">{tenantName}</p>
              {user?.email && (
                <p className="text-xs text-muted-foreground truncate">{user.email}</p>
              )}
            </div>
          </div>

          <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
            {menuItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setIsMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-4 py-3 rounded-lg transition-colors',
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                  )
                }
              >
                <item.icon className="size-5 shrink-0" />
                <span className="font-medium text-sm">{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="p-4 border-t border-border">
            <Button variant="outline" className="w-full justify-start" onClick={handleLogout}>
              <LogOut className="size-5" />
              Logout
            </Button>
          </div>
        </div>
      </aside>

      {isMobileOpen && (
        <div
          onClick={() => setIsMobileOpen(false)}
          className="lg:hidden fixed inset-0 bg-background/80 backdrop-blur-sm z-30"
        />
      )}
    </>
  );
};

export default TenantSidebar;
