import React from 'react';
import { LayoutDashboard, Users, BedDouble, Wallet, FileWarning, Settings, LogOut, X, Receipt, Inbox, BookOpen } from 'lucide-react';

import BrandWordmark from './BrandWordmark';
import { useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const location = useLocation();
  const { role, signOut } = useAuth();

  const menuItems = role === 'owner' ? [
    { icon: LayoutDashboard, label: 'Dashboard', path: '/dashboard' },
    { icon: BookOpen, label: 'Month Register', path: '/register' },
    { icon: Inbox, label: 'Applications', path: '/applications' },
    { icon: Users, label: 'Tenants', path: '/tenants' },
    { icon: BedDouble, label: 'Rooms', path: '/rooms' },
    { icon: Wallet, label: 'Payments', path: '/payments' },
    { icon: Receipt, label: 'Expenses', path: '/expenses' },
    { icon: FileWarning, label: 'Complaints', path: '/complaints' },
  ] : [
    { icon: LayoutDashboard, label: 'My Dashboard', path: '/my-dashboard' },
  ];

  return (
    <aside className={cn(
      'fixed inset-y-0 left-0 z-40 w-64 bg-card border-r border-border transform transition-transform duration-300 ease-in-out md:translate-x-0 flex flex-col',
      isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
    )}>
      <div className="h-16 px-6 flex items-center justify-between border-b border-border">
        <BrandWordmark markClassName="size-[3.75rem]" textClassName="text-lg" />
        <Button variant="ghost" size="icon" onClick={onClose} className="md:hidden">
          <X className="size-5" />
        </Button>
      </div>

      <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
        <p className="px-3 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-2 mt-1">Menu</p>
        {menuItems.map((item) => {
          const isActive = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={onClose}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          );
        })}

        {role === 'owner' && (
          <>
            <Separator className="my-4" />
            <p className="px-3 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">System</p>
            <Link
              to="/settings"
              onClick={onClose}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors',
                location.pathname === '/settings'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
            >
              <Settings className="size-4" />
              Settings
            </Link>
          </>
        )}
      </nav>

      <div className="p-4 border-t border-border">
        <Button variant="outline" className="w-full justify-start" onClick={signOut}>
          <LogOut className="size-4" />
          Sign Out
        </Button>
      </div>
    </aside>
  );
};

export default Sidebar;
