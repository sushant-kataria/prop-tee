import React, { useState } from 'react';
import { Search, Bell, Sparkles, Menu, LogOut, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSupabase } from '../hooks/useSupabase';
import ThemeToggle from './ThemeToggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

interface HeaderProps {
  onOpenAi: () => void;
  onToggleMenu: () => void;
}

interface Payment {
  id: number;
  tenantId: number;
  amount: number;
  status: string;
  tenants: {
    name: string;
    room_number: string;
  };
}

interface Complaint {
  id: number;
  tenantId: number;
  title: string;
  status: string;
  tenants: {
    name: string;
  };
}

const Header: React.FC<HeaderProps> = ({ onOpenAi, onToggleMenu }) => {
  const { signOut, user, role } = useAuth();
  const [showNotifications, setShowNotifications] = useState(false);

  const { data: allPayments } = useSupabase<Payment>('payments');
  const { data: allComplaints } = useSupabase<Complaint>('complaints');

  const pendingPayments = allPayments.filter(p =>
    p.status === 'Pending' || p.status === 'Overdue'
  );
  const openComplaints = allComplaints.filter(c =>
    c.status === 'Pending' || c.status === 'Open'
  );
  const notificationCount = pendingPayments.length + openComplaints.length;

  return (
    <header className="h-16 bg-background/90 backdrop-blur-md border-b border-border flex items-center justify-between px-4 md:px-6 sticky top-0 z-20">
      <div className="flex items-center gap-4 flex-1">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleMenu}
          className="md:hidden -ml-2"
        >
          <Menu className="size-5" />
        </Button>

        {role === 'owner' && (
          <div className="relative w-full max-w-sm hidden sm:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search tenants..."
              className="pl-9 bg-secondary/50"
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        {role === 'owner' && (
          <Button size="sm" onClick={onOpenAi} className="hidden sm:inline-flex">
            <Sparkles className="size-3.5" />
            Ask AI
          </Button>
        )}

        <ThemeToggle />

        <Popover open={showNotifications} onOpenChange={setShowNotifications}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="icon" className="relative rounded-full">
              <Bell className="size-4" />
              {notificationCount > 0 && (
                <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-foreground" />
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <div className="p-3 border-b border-border">
              <h4 className="font-semibold text-sm">Notifications</h4>
            </div>
            <div className="max-h-[300px] overflow-y-auto">
              {notificationCount === 0 ? (
                <div className="p-8 text-center text-muted-foreground text-sm">
                  <Check className="size-8 mx-auto mb-2 opacity-50" />
                  All caught up!
                </div>
              ) : (
                <div className="p-1">
                  {pendingPayments.map(payment => (
                    <div key={`payment-${payment.id}`} className="p-3 hover:bg-muted/50 rounded-lg flex gap-3 border-b border-border last:border-0">
                      <div className="size-2 rounded-full bg-foreground mt-2 shrink-0" />
                      <div>
                        <p className="text-sm font-medium">
                          {payment.status === 'Overdue' ? 'Rent Overdue' : 'Rent Pending'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {payment.tenants?.name} (Room {payment.tenants?.room_number}) owes ₹{payment.amount}
                        </p>
                      </div>
                    </div>
                  ))}
                  {openComplaints.map(complaint => (
                    <div key={`complaint-${complaint.id}`} className="p-3 hover:bg-muted/50 rounded-lg flex gap-3 border-b border-border last:border-0">
                      <div className="size-2 rounded-full bg-foreground mt-2 shrink-0" />
                      <div>
                        <p className="text-sm font-medium">New Complaint</p>
                        <p className="text-xs text-muted-foreground">
                          {complaint.title} by {complaint.tenants?.name}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </PopoverContent>
        </Popover>

        <Separator orientation="vertical" className="h-6 hidden sm:block" />

        <div className="flex items-center gap-3 pl-1">
          <Avatar className="size-8 border border-border">
            <AvatarFallback className="text-xs bg-secondary">
              {user?.email?.charAt(0).toUpperCase() || 'U'}
            </AvatarFallback>
          </Avatar>
          <div className="hidden md:block">
            <p className="text-sm font-medium leading-none">{role === 'owner' ? 'Owner' : 'Tenant'}</p>
            <button
              onClick={signOut}
              className="text-[10px] text-muted-foreground mt-1 leading-none hover:text-foreground flex items-center gap-1"
            >
              <LogOut className="size-3" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
