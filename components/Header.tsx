import React, { useState, useMemo } from 'react';
import { Search, Bell, Sparkles, Menu, LogOut, Check, CreditCard, AlertCircle, FileText, MessageSquare, ChevronRight } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSupabase } from '../hooks/useSupabase';
import ThemeToggle from './ThemeToggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Tenant, Payment, Complaint } from '../types';
import { type CloudTenant } from '../lib/cloudTenants';

interface HeaderProps {
  onOpenAi: () => void;
  onToggleMenu: () => void;
}

const Header: React.FC<HeaderProps> = ({ onOpenAi, onToggleMenu }) => {
  const navigate = useNavigate();
  const { signOut, user, role, isDemo } = useAuth();
  const [showNotifications, setShowNotifications] = useState(false);
  const location = useLocation();
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [clearedTimestamp, setClearedTimestamp] = useState<number>(() => {
    return Number(localStorage.getItem('pg_notifications_cleared_at') || 0);
  });

  const { data: allPayments } = useSupabase<Payment>('payments');
  const { data: allComplaints } = useSupabase<Complaint>('complaints');
  const { data: allTenants } = useSupabase<Tenant>('tenants');
  const { data: allApplications } = useSupabase<CloudTenant>('applications');

  const currentMonth = useMemo(() => new Date().toISOString().slice(0, 7), []);

  // Compute dynamic notifications
  const rawNotifications = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      description: string;
      time?: string;
      timestamp: number;
      type: 'payment' | 'due' | 'complaint' | 'application';
      link: string;
    }> = [];

    // If Tenant: show tenant-specific notifications (resolved complaints, payment receipts)
    if (role === 'tenant') {
      const userEmail = (user?.email || localStorage.getItem('pg_user_email') || '').toLowerCase().trim();
      const myTenant = allTenants.find(t => t.email?.toLowerCase().trim() === userEmail || t.auth_user_id === user?.id);
      
      if (myTenant) {
        // 1. Resolved Complaints
        const myResolvedComplaints = allComplaints.filter(c => String(c.tenantId) === String(myTenant.id) && c.status === 'Resolved');
        myResolvedComplaints.forEach(c => {
          list.push({
            id: `resolved-${c.id}`,
            title: 'Complaint Resolved! 🎉',
            description: `Your maintenance issue "${c.title}" was resolved by management.`,
            time: c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Recently',
            timestamp: c.created_at ? new Date(c.created_at).getTime() : Date.now(),
            type: 'complaint',
            link: '/my-complaints',
          });
        });

        // 2. In Progress Complaints
        const myInProgress = allComplaints.filter(c => String(c.tenantId) === String(myTenant.id) && c.status === 'In Progress');
        myInProgress.forEach(c => {
          list.push({
            id: `inprog-${c.id}`,
            title: 'Maintenance in Progress 🔧',
            description: `Management is working on "${c.title}".`,
            time: c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Recently',
            timestamp: c.created_at ? new Date(c.created_at).getTime() : Date.now(),
            type: 'complaint',
            link: '/my-complaints',
          });
        });

        // 3. Payment Receipts
        const myPayments = allPayments.filter(p => String(p.tenantId) === String(myTenant.id));
        myPayments.slice(0, 3).forEach(p => {
          list.push({
            id: `tenant-pay-${p.id}`,
            title: 'Payment Confirmed',
            description: `₹${Number(p.amount || 0).toLocaleString()} payment verified.`,
            time: p.date ? new Date(p.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Recently',
            timestamp: p.date ? new Date(p.date).getTime() : Date.now(),
            type: 'payment',
            link: '/my-payments',
          });
        });
      }
      return list;
    }

    // Owner notifications:
    // 1. Recent Completed Payments (Received rent alerts)
    const recentPayments = [...allPayments]
      .sort((a, b) => new Date(b.date || '').getTime() - new Date(a.date || '').getTime())
      .slice(0, 4);

    recentPayments.forEach(p => {
      const tenant = allTenants.find(t => t.id === p.tenantId);
      const timeMs = p.date ? new Date(p.date).getTime() : Date.now();
      list.push({
        id: `pay-${p.id}`,
        title: 'Rent Payment Received',
        description: `₹${Number(p.amount || 0).toLocaleString()} received from ${tenant?.name || 'Tenant'} (Room ${tenant?.roomNumber || 'N/A'})`,
        time: p.date ? new Date(p.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Recently',
        timestamp: timeMs,
        type: 'payment',
        link: '/payments',
      });
    });

    // 2. Pending Applications (from tenants with application_status = 'pending')
    const pendingApps = allApplications.filter(
      (a) => a.application_status?.toLowerCase() === 'pending'
    );
    pendingApps.forEach(app => {
      list.push({
        id: `app-${app.id}`,
        title: 'New Room Application',
        description: `${app.name || 'Applicant'} submitted an application for review`,
        timestamp: app.created_at ? new Date(app.created_at).getTime() : Date.now(),
        type: 'application',
        link: '/applications',
      });
    });

    // 3. Open Complaints
    const openComplaints = allComplaints.filter(c => c.status === 'Pending' || c.status === 'In Progress');
    openComplaints.forEach(c => {
      list.push({
        id: `comp-${c.id}`,
        title: 'Maintenance Issue',
        description: `${c.title || 'Complaint'} lodged for room maintenance`,
        timestamp: c.created_at ? new Date(c.created_at).getTime() : Date.now(),
        type: 'complaint',
        link: '/complaints',
      });
    });

    // 4. Overdue Rent Alerts
    const unpaidTenants = allTenants.filter(t => t.status === 'Active').filter(t => {
      const paid = allPayments
        .filter(p => p.tenantId === t.id && p.date?.startsWith(currentMonth) && p.type === 'Rent')
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      return (Number(t.rentAmount) || 0) > paid;
    });

    if (unpaidTenants.length > 0) {
      list.push({
        id: 'dues-summary',
        title: 'Rent Payment Pending',
        description: `${unpaidTenants.length} active tenant${unpaidTenants.length > 1 ? 's have' : ' has'} pending dues for this month.`,
        timestamp: Date.now(),
        type: 'due',
        link: '/dashboard?modal=dues',
      });
    }

    return list;
  }, [allPayments, allComplaints, allTenants, allApplications, currentMonth, role, user?.id, user?.email]);

  // Filter by cleared timestamp
  const notifications = useMemo(() => {
    if (!clearedTimestamp) return rawNotifications;
    return rawNotifications.filter(n => n.timestamp > clearedTimestamp);
  }, [rawNotifications, clearedTimestamp]);

  const handleClearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    localStorage.setItem('pg_notifications_cleared_at', String(now));
    setClearedTimestamp(now);
  };

  const handleNotificationClick = (link: string) => {
    setShowNotifications(false);
    navigate(link);
  };

  return (
    <header className="sticky top-0 z-20 bg-background/90 backdrop-blur-md pt-[env(safe-area-inset-top)] md:border-b md:border-border">
      {/* Mobile iPhone-style Top Bar */}
      <div className="flex md:hidden items-center justify-between px-4 h-14 gap-2">
        <button
          type="button"
          onClick={onToggleMenu}
          aria-label="Open menu"
          className="size-10 rounded-full bg-card border border-border/80 shadow-xs flex items-center justify-center text-foreground shrink-0 active:scale-95 transition-transform"
        >
          <span className="font-bold text-sm">AP</span>
        </button>
        <button type="button" className="flex-1 text-left" onClick={() => navigate(role === 'owner' ? '/dashboard' : '/my-dashboard')}>
          <b className="block text-xs uppercase tracking-wide">Ashirwad PG</b>
          <span className="text-xs text-muted-foreground capitalize">{role} workspace</span>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          {isDemo && <span className="workspace-tag">Demo data</span>}
          {role === 'owner' ? (
            <button
              type="button"
              onClick={() => {
                if (location.pathname === '/dashboard') window.dispatchEvent(new Event('owner-find'));
                else setMobileSearchOpen(v => !v);
              }}
              aria-label="Search tenants or rooms"
              className="size-10 rounded-full bg-card border border-border/80 shadow-xs flex items-center justify-center text-foreground active:scale-95 transition-transform"
            >
              <Search className="size-4" />
            </button>
          ) : (
            <ThemeToggle size={26} />
          )}
        </div>
      </div>

      {mobileSearchOpen && role === 'owner' && (
        <div className="px-4 pb-3 md:hidden">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              autoFocus
              type="text"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search tenant name, room or phone..."
              className="pl-10 pr-4 h-10 rounded-full bg-card border border-border text-sm shadow-xs"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const q = searchValue.trim();
                  setMobileSearchOpen(false);
                  navigate(q ? `/tenants?q=${encodeURIComponent(q)}` : '/tenants');
                }
                if (e.key === 'Escape') {
                  setMobileSearchOpen(false);
                }
              }}
            />
          </div>
        </div>
      )}

      {/* Desktop Header */}
      <div className="hidden md:flex h-16 items-center justify-between px-6">
      <div className="flex items-center gap-4 flex-1">
        {role === 'owner' && (
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              type="text"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search tenants, rooms, payments..."
              className="pl-9 bg-card h-9 rounded-full text-xs sm:text-sm"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const q = searchValue.trim();
                  navigate(q ? `/tenants?q=${encodeURIComponent(q)}` : '/tenants');
                }
              }}
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        {role === 'owner' &&
          (!user?.email ||
            ['sudhirkataria8765@gmail.com', 'sushantkat@gmail.com'].includes(
              user.email.toLowerCase().trim()
            )) && (
            <Button size="sm" onClick={onOpenAi} className="h-9 text-xs rounded-full">
              <Sparkles className="size-3.5" />
              Ask AI
            </Button>
          )}

        <ThemeToggle />

        <Popover open={showNotifications} onOpenChange={setShowNotifications}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="icon" className="relative rounded-full h-9 w-9 bg-card">
              <Bell className="size-4" />
              {notifications.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-destructive text-destructive-foreground text-xs font-semibold rounded-full flex items-center justify-center px-1 border-2 border-background">
                  {notifications.length > 9 ? '9+' : notifications.length}
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 sm:w-96 p-0 shadow-xl">
            <div className="p-3.5 border-b border-border flex items-center justify-between bg-muted/30">
              <div className="flex items-center gap-2">
                <h4 className="font-semibold text-sm">Notifications</h4>
                {notifications.length > 0 && (
                  <Badge variant="secondary" className="text-xs h-5 px-1.5 font-mono">
                    {notifications.length}
                  </Badge>
                )}
              </div>
              {notifications.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearAll}
                  className="text-xs h-7 text-muted-foreground hover:text-foreground px-2"
                >
                  Clear All
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground font-medium">Real-time alerts</span>
              )}
            </div>
            
            <div className="max-h-[340px] overflow-y-auto divide-y divide-border">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground text-sm">
                  <Check className="size-8 mx-auto mb-2 opacity-50 text-emerald-500" />
                  <p className="font-medium text-foreground">All caught up!</p>
                  <p className="text-xs text-muted-foreground mt-0.5">No pending alerts or notifications.</p>
                </div>
              ) : (
                notifications.map(n => (
                  <div 
                    key={n.id} 
                    onClick={() => handleNotificationClick(n.link)}
                    className="p-3.5 hover:bg-accent/50 transition-colors flex items-start gap-3 cursor-pointer group"
                  >
                    <div className={`p-2 rounded-lg shrink-0 mt-0.5 ${
                      n.type === 'payment' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' :
                      n.type === 'due' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' :
                      n.type === 'application' ? 'bg-primary/10 text-primary' :
                      'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    }`}>
                      {n.type === 'payment' && <CreditCard className="size-4" />}
                      {n.type === 'due' && <AlertCircle className="size-4" />}
                      {n.type === 'application' && <FileText className="size-4" />}
                      {n.type === 'complaint' && <MessageSquare className="size-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-xs font-semibold text-foreground truncate">{n.title}</p>
                        {n.time && <span className="text-xs text-muted-foreground shrink-0">{n.time}</span>}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2 leading-relaxed">
                        {n.description}
                      </p>
                    </div>
                    <ChevronRight className="size-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0 self-center" />
                  </div>
                ))
              )}
            </div>
          </PopoverContent>
        </Popover>

        <Separator orientation="vertical" className="h-6" />

        <div className="flex items-center gap-3 pl-1">
          <Avatar className="size-8 border border-border">
            <AvatarFallback className="text-xs bg-secondary font-semibold">
              {user?.email?.charAt(0).toUpperCase() || 'U'}
            </AvatarFallback>
          </Avatar>
          <div>
            <p className="text-sm font-medium leading-none">{role === 'owner' ? 'Owner' : 'Tenant'}</p>
            <button
              onClick={signOut}
              className="text-xs text-muted-foreground mt-1 leading-none hover:text-foreground flex items-center gap-1"
            >
              <LogOut className="size-3" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
      </div>
    </header>
  );
};

export default Header;
