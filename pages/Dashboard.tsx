import RecordPaymentModal from '../components/RecordPaymentModal';
import AddTenantModal from '../components/AddTenantModal';
import React, { useState, useEffect, useMemo, Suspense, lazy } from 'react';
import { 
  Users, IndianRupee, PieChart, AlertCircle, TrendingUp, ArrowRight, 
  Loader2, Download, Calendar, Phone, MessageSquare, BedDouble, CheckCircle2, 
  ExternalLink, Search, Sparkles, X, ChevronRight, ChevronDown, MessageCircle, QrCode
} from 'lucide-react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { Choices, Capacity, rupees } from '../components/OwnerInsights';

// The chart library is large, so it loads after the rest of the home screen.
const RevenueChart = lazy(() => import('../components/RevenueChart'));
import TenantDetailsModal from '../components/TenantDetailsModal';
import PaymentClaimsPanel from '../components/PaymentClaimsPanel';
import RoomDetailsModal from '../components/RoomDetailsModal';
import PendingBreakdownModal from '../components/PendingBreakdownModal';
import PromisedPaymentsCard from '../components/PromisedPaymentsCard';
import PendingDuesExportSheet from '../components/PendingDuesExportSheet';
import ActivityFeed from '../components/ActivityFeed';
import type { CloudTenant } from '../lib/cloudTenants';
import { useSupabase } from '../hooks/useSupabase';
import { useAuth } from '../context/AuthContext';
import { Tenant, Room, Payment, Expense, RoomHistoryEntry, PaymentClaim, Complaint } from '../types';
import { computeTenantBalanceSummary, TenantBalanceSummary } from '../lib/balances';
import { dueMonthsText, rentReminderLink, rentReminderText } from '../lib/rentReminder';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { toast } from '../lib/toast';
import { PageSkeleton } from '@/components/ui/skeleton';

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { role } = useAuth();
  const { data: tenants, loading: l1 } = useSupabase<Tenant>('tenants');
  const { data: rooms, loading: l2 } = useSupabase<Room>('rooms');
  const { data: payments, loading: l3 } = useSupabase<Payment>('payments');
  const { data: expenses, loading: l4 } = useSupabase<Expense>('expenses');
  const { data: roomHistory, loading: l5 } = useSupabase<RoomHistoryEntry>('room_history');
  const { data: paymentClaims } = useSupabase<PaymentClaim>('payment_claims');
  const pendingClaims = paymentClaims.filter((c) => c.status === 'pending');
  const { data: complaints } = useSupabase<Complaint>('complaints');
  const { data: applications } = useSupabase<CloudTenant>('applications');
  const openComplaints = complaints.filter((c) => c.status !== 'Resolved').length;
  const newApplications = applications.filter((a) => a.application_status === 'pending').length;
  const claimsRef = React.useRef<HTMLDivElement>(null);
  const greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  })();
  
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7)); // YYYY-MM

  // Drilldown Modal States
  const [activeModal, setActiveModal] = useState<'tenants' | 'collection' | 'occupancy' | 'dues' | null>(null);
  const [tenantSearchQuery, setTenantSearchQuery] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [viewingTenant, setViewingTenant] = useState<Tenant | null>(null);
  const [viewingRoom, setViewingRoom] = useState<Room | null>(null);
  const [breakdownTarget, setBreakdownTarget] = useState<{ tenant: Tenant; summary: TenantBalanceSummary } | null>(null);
  const [duesExportOpen, setDuesExportOpen] = useState(false);

  useEffect(() => {
    const modalParam = searchParams.get('modal');
    if (modalParam === 'dues' || modalParam === 'tenants' || modalParam === 'collection' || modalParam === 'occupancy') {
      setActiveModal(modalParam);
    }
  }, [searchParams]);

  useEffect(() => {
    if (role === 'tenant') {
      navigate('/my-dashboard', { replace: true });
    }
  }, [role, navigate]);

  const isLoading = l1 || l2 || l3 || l4 || l5;

  const formattedMonthName = useMemo(() => {
    try {
      return new Date(selectedMonth + '-01').toLocaleString('default', { month: 'long', year: 'numeric' });
    } catch {
      return selectedMonth;
    }
  }, [selectedMonth]);

  // Real-time Dashboard Stats (exclude Left/past tenants from current active headcount)
  const activeTenantsList = useMemo(() => tenants.filter(t => t.status === 'Active'), [tenants]);
  const totalTenants = useMemo(() => tenants.filter(t => t.status !== 'Left').length, [tenants]);
  const totalRooms = rooms.length;
  const occupiedRooms = useMemo(() => rooms.filter(r => r.status === 'Occupied' || tenants.some(t => String(t.roomNumber) === String(r.number || (r as any).roomNumber) && t.status !== 'Left')).length, [rooms, tenants]);
  const occupancyRate = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0;
  
  // Total bed calculations
  const bedStats = useMemo(() => {
    let totalBeds = 0;
    let occupiedBeds = 0;
    rooms.filter(r => r.status !== 'Maintenance').forEach(r => {
      const cap = Number(r.capacity) || (r.type?.toLowerCase().includes('double') ? 2 : r.type?.toLowerCase().includes('triple') ? 3 : 1);
      totalBeds += cap;
      const roomNum = r.number || (r as any).roomNumber;
      const roomTenants = tenants.filter(t => String(t.roomNumber) === String(roomNum) && t.status !== 'Left');
      const dbOcc = Number((r as any).current_occupancy ?? r.currentOccupancy ?? 0);
      const effectiveOccupied = Math.min(
        cap,
        r.status === 'Occupied' ? Math.max(roomTenants.length, dbOcc, cap) : Math.max(roomTenants.length, dbOcc)
      );
      occupiedBeds += effectiveOccupied;
    });
    return {
      totalBeds,
      occupiedBeds,
      vacantBeds: Math.max(0, totalBeds - occupiedBeds),
    };
  }, [rooms, tenants]);

  const getPaymentBillingMonth = (p: Payment) => p.billing_month || (p.date ? p.date.substring(0, 7) : '');

  // Payments for the selected billing month in chronological order (latest first)
  const currentMonthPayments = useMemo(() => {
    return payments
      .filter(p => getPaymentBillingMonth(p) === selectedMonth)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [payments, selectedMonth]);

  // Financials for the selected month
  const monthlyRevenue = useMemo(() => {
    return currentMonthPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }, [currentMonthPayments]);

  // Calculate unpaid tenants & cumulative dues through the selected month
  const unpaidTenantsList = useMemo(() => {
    const active = tenants.filter(t => t.status !== 'Left');
    return active.map(t => {
      const summary = computeTenantBalanceSummary(t, selectedMonth, payments, roomHistory);
      return {
        ...t,
        paidThisMonth: summary.currentMonthPaid,
        dueAmount: summary.totalPending,
        summary,
      };
    }).filter(t => t.dueAmount > 0);
  }, [tenants, payments, roomHistory, selectedMonth]);

  const totalDues = useMemo(() => {
    return unpaidTenantsList.reduce((sum, t) => sum + t.dueAmount, 0);
  }, [unpaidTenantsList]);

  const [quickAction, setQuickAction] = useState<'pay' | 'add' | null>(null);
  const [scope, setScope] = useState('Current');
  const [dueFilter, setDueFilter] = useState('All');
  const [methodFilter, setMethodFilter] = useState('All');
  React.useEffect(() => {
    setScope('Current');
    setTenantSearchQuery('');
    setMethodFilter('All');
    setDueFilter('All');
  }, [activeModal, selectedMonth]);
  const paymentTypes = [...new Set(currentMonthPayments.map(p => p.method || 'Other'))];
  const receipts = currentMonthPayments.filter(p => methodFilter === 'All' || (p.method || 'Other') === methodFilter);
  const visibleDues = unpaidTenantsList.filter(t => {
    if (dueFilter === 'Partial') return t.paidThisMonth > 0 && t.summary.currentMonthBalance > 0;
    if (dueFilter === 'Earlier') return t.summary.previousPendingTotal > 0;
    if (dueFilter === 'Follow-up') return t.followup_date || t.followup_label;
    return true;
  });
  const previous = unpaidTenantsList.reduce((sum,t) => sum + t.summary.previousPendingTotal, 0);
  const filteredTenants = useMemo(() => {
    const scoped = tenants.filter(t => scope === 'Former' ? t.status === 'Left'
      : scope === 'Notice' ? t.status === 'Notice Period' : t.status !== 'Left');
    const q = tenantSearchQuery.toLowerCase().trim();
    if (!q) return scoped;
    return scoped.filter(t =>
      t.name?.toLowerCase().includes(q) || 
      String(t.roomNumber || '').toLowerCase().includes(q) ||
      t.phone?.toLowerCase().includes(q) ||
      t.status?.toLowerCase().includes(q)
    );
  }, [tenants, tenantSearchQuery, scope]);

  // Global Search across Tenants and Rooms
  const searchedTenants = useMemo(() => {
    if (!globalSearch.trim()) return [];
    const q = globalSearch.toLowerCase().trim();
    return tenants.filter(t => 
      t.name?.toLowerCase().includes(q) ||
      (/\d/.test(q) && t.phone?.replace(/\D/g, '').includes(q.replace(/\D/g, ''))) ||
      String(t.roomNumber || '').toLowerCase().includes(q) ||
      t.email?.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [tenants, globalSearch]);

  const searchedRooms = useMemo(() => {
    if (!globalSearch.trim()) return [];
    const q = globalSearch.toLowerCase().trim();
    return rooms.filter(r => {
      const num = String(r.number || (r as any).roomNumber || '').toLowerCase();
      const type = (r.type || '').toLowerCase();
      return num.includes(q) || type.includes(q) || `room ${num}`.includes(q);
    }).slice(0, 8);
  }, [rooms, globalSearch]);

  // Categorized Room Occupancy Breakdown (Unoccupied First, then Occupied)
  const roomOccupancyData = useMemo(() => {
    return rooms.filter(room => room.status !== 'Maintenance').map(room => {
      const roomNum = room.number || (room as any).roomNumber;
      const roomTenants = tenants.filter(t => String(t.roomNumber) === String(roomNum) && t.status !== 'Left');
      const cap = Number(room.capacity) || (room.type?.toLowerCase().includes('double') ? 2 : room.type?.toLowerCase().includes('triple') ? 3 : 1);
      const dbOcc = Number((room as any).current_occupancy ?? room.currentOccupancy ?? 0);
      const effectiveOccupied = Math.min(
        cap,
        room.status === 'Occupied' ? Math.max(roomTenants.length, dbOcc, cap) : Math.max(roomTenants.length, dbOcc)
      );
      const vacantCount = Math.max(0, cap - effectiveOccupied);
      const isFullyOccupied = vacantCount === 0;
      return { room, roomNum, roomTenants, cap, vacantCount, isFullyOccupied };
    });
  }, [rooms, tenants]);

  const vacantRoomsList = useMemo(() => {
    return roomOccupancyData.filter(r => r.vacantCount > 0).sort((a, b) => b.vacantCount - a.vacantCount);
  }, [roomOccupancyData]);

  const occupiedRoomsList = useMemo(() => {
    return roomOccupancyData.filter(r => r.vacantCount === 0);
  }, [roomOccupancyData]);


  // Opens WhatsApp to the tenant with the rent reminder written; the owner presses Send.
  const handleSendWhatsAppReminder = (tenant: typeof unpaidTenantsList[0]) => {
    const link = rentReminderLink(
      tenant.phone,
      rentReminderText({
        name: tenant.name || 'Tenant',
        room: String(tenant.roomNumber || ''),
        amount: tenant.dueAmount,
        months: dueMonthsText(tenant.summary, selectedMonth),
        promisedDate: tenant.followup_date ? String(tenant.followup_date) : null,
      })
    );
    if (!link) {
      toast.error(`No valid mobile number for ${tenant.name || 'this tenant'}`);
      return;
    }
    window.open(link, '_blank');
  };

  const generatePDF = async () => {
    if (isLoading) {
      toast.info('Still loading, try again in a moment');
      return;
    }

    try {
      const { jsPDF } = await import('jspdf');
      await import('jspdf-autotable');
      const doc = new jsPDF();
      const monthName = formattedMonthName;
      
      const monthExpenses = expenses.filter(e => e.date && e.date.startsWith(selectedMonth));
      const totalExp = monthExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const monthPayments = payments.filter(p => getPaymentBillingMonth(p) === selectedMonth);
      const totalColl = monthPayments.filter(p => p.type === 'Rent').reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      const activeTenants = tenants.filter(t => t.status !== 'Left');
      const expectedRent = activeTenants.reduce((sum, t) => sum + (Number(t.rentAmount) || 0), 0);
      const netProfit = totalColl - totalExp;

      doc.setFontSize(20);
      doc.text('Ashirwad PG - Monthly Report', 14, 20);
      doc.setFontSize(10);
      doc.text(`Generated: ${new Date().toLocaleDateString()} | Period: ${monthName}`, 14, 28);
      
      doc.setDrawColor(200);
      doc.setFillColor(245, 247, 250);
      doc.roundedRect(14, 34, 182, 30, 2, 2, 'FD');
      
      doc.setFontSize(10);
      doc.text(`Expected Rent: Rs. ${expectedRent.toLocaleString('en-IN')}`, 20, 44);
      doc.text(`Total Collected: Rs. ${totalColl.toLocaleString('en-IN')}`, 110, 44);
      doc.text(`Total Expenses: Rs. ${totalExp.toLocaleString('en-IN')}`, 20, 54);
      doc.text(`Net Profit: Rs. ${netProfit.toLocaleString('en-IN')}`, 110, 54);

      (doc as any).autoTable({
        startY: 70,
        head: [['Tenant', 'Room', 'Rent', 'Paid', 'Due', 'Status']],
        body: activeTenants.map(t => {
          const paid = monthPayments.filter(p => p.tenantId === t.id && p.type === 'Rent').reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
          const rent = Number(t.rentAmount) || 0;
          const due = Math.max(0, rent - paid);
          return [t.name || 'Unknown', t.roomNumber || '-', `Rs. ${rent}`, `Rs. ${paid}`, `Rs. ${due}`, due === 0 ? 'Paid' : 'Pending'];
        }),
      });

      doc.save(`Ashirwad-PG-${selectedMonth}.pdf`);
    } catch (e) {
      console.error('Failed to generate PDF:', e);
      toast('Could not generate PDF report. Check console for details.');
    }
  };

  if (isLoading) {
    return (
      <PageSkeleton />
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-28 md:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-[30px] leading-tight font-semibold tracking-tight text-foreground">{greeting}</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Here's how <span className="font-medium text-foreground">{formattedMonthName}</span> looks
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* Month Selector Button */}
          <div className="relative">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 sm:h-9 px-2.5 sm:px-3 text-xs font-semibold gap-1.5 bg-card border-border hover:bg-accent shadow-sm"
            >
              <Calendar className="size-3.5 text-muted-foreground" />
              <span>{formattedMonthName}</span>
              <ChevronDown className="size-3 text-muted-foreground ml-0.5" />
            </Button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              max={new Date().toISOString().slice(0, 7)}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              title="Select Month"
            />
          </div>

          {/* Report Download Button */}
          <Button
            type="button"
            size="sm"
            onClick={generatePDF}
            disabled={isLoading}
            className="h-8 sm:h-9 px-2.5 sm:px-3 text-xs font-semibold gap-1.5 shadow-sm shrink-0"
          >
            <Download className="size-3.5" />
            <span>Report</span>
          </Button>
        </div>
      </div>

      <section aria-label="Property overview" className="grid gap-3 lg:grid-cols-2">
        <button type="button" className="money-panel text-left flex flex-col justify-center" onClick={() => setActiveModal('collection')}>
          <span className="flex w-full justify-between text-sm font-medium">Collections · {formattedMonthName}<ArrowRight size={18}/></span>
          <strong key={selectedMonth}>{rupees(monthlyRevenue)}</strong>
          <span className="text-sm text-white/80">{currentMonthPayments.length} {currentMonthPayments.length === 1 ? "payment" : "payments"} · by billing month</span>
        </button>
        <div className="rounded-3xl border border-border bg-card divide-y divide-border px-4">
          {([
            ['dues', 'Outstanding dues', rupees(totalDues), unpaidTenantsList.length + ' current tenants'],
            ['tenants', 'Current tenants', totalTenants, activeTenantsList.length + ' active'],
            ['occupancy', 'Room occupancy', totalRooms ? occupancyRate + '%' : '—', bedStats.vacantBeds + ' beds free'],
          ] as const).map(([id, title, value, hint]) => (
            <button type="button" key={id} onClick={() => setActiveModal(id)}
              className="flex items-center justify-between gap-2 text-left w-full py-3">
              <span className="text-sm font-medium">{title}<span className="block text-xs text-muted-foreground">{hint}</span></span>
              <span className="flex gap-2 items-center font-semibold text-lg">{value}<ArrowRight size={15}/></span>
            </button>
          ))}
        </div>
      </section>
      {role === 'owner' && <div className="flex gap-2">
        <button type="button" className="rounded-full bg-primary text-primary-foreground h-11 px-4 flex-1 sm:flex-none text-sm font-semibold" onClick={() => setQuickAction('pay')}>Record payment</button>
        <button type="button" className="rounded-full bg-card border border-border h-11 px-4 flex-1 sm:flex-none text-sm font-semibold" onClick={() => setQuickAction('add')}>Add tenant</button>
        {quickAction === 'pay' && <RecordPaymentModal isOpen tenantsList={tenants} defaultMonth={selectedMonth} onClose={() => setQuickAction(null)}/>}
        {quickAction === 'add' && <AddTenantModal isOpen onClose={() => setQuickAction(null)}/>}
      </div>}

      <div className="relative">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Find a tenant or room"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            className="pl-10 pr-9 h-11 text-sm bg-card border-border shadow-sm rounded-2xl"
          />
          {globalSearch && (
            <button
              onClick={() => setGlobalSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground rounded-full hover:bg-secondary"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        {/* Real-time Global Search Results Dropdown */}
        {globalSearch.trim() && (
          <div className="absolute top-full left-0 right-0 z-30 mt-1.5 bg-background/95 backdrop-blur-md rounded-xl border border-border shadow-2xl overflow-hidden animate-in fade-in-50 zoom-in-95 max-h-[75vh] flex flex-col">
            <div className="p-2.5 bg-secondary/40 border-b border-border flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Search results for "<strong className="text-foreground">{globalSearch}</strong>"
              </span>
              <span className="text-xs font-mono">
                {searchedTenants.length} Tenants • {searchedRooms.length} Rooms
              </span>
            </div>

            <div className="overflow-y-auto p-2 space-y-3 divide-y divide-border/50">
              {/* Tenants Category */}
              {searchedTenants.length > 0 && (
                <div className="space-y-1 pt-1 first:pt-0">
                  <p className="px-2 text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                    <Users className="size-3" />
                    Tenants ({searchedTenants.length})
                  </p>
                  <div className="space-y-1">
                    {searchedTenants.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => {
                          setViewingTenant(t);
                          setGlobalSearch('');
                        }}
                        className="p-2.5 rounded-lg hover:bg-accent cursor-pointer flex items-center justify-between gap-2 transition-colors group"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="size-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-semibold text-xs shrink-0 group-hover:scale-105 transition-transform">
                            {(t.name || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-xs sm:text-sm text-foreground truncate group-hover:text-primary">
                              {t.name}
                            </p>
                            <p className="text-xs text-muted-foreground font-mono">
                              Room <span className="text-foreground font-semibold">#{t.roomNumber || 'N/A'}</span> • ₹{Number(t.rentAmount || 0).toLocaleString('en-IN')} {t.phone && '• •••• ' + t.phone.slice(-4)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {(() => {
                            const sum = computeTenantBalanceSummary(t, selectedMonth, payments, roomHistory);
                            const isCleared = sum.totalPending === 0;
                            return (
                              <Badge variant={isCleared ? 'default' : 'outline'} className="text-xs">
                                {isCleared ? 'Paid' : `₹${sum.totalPending.toLocaleString('en-IN')} Pending`}
                              </Badge>
                            );
                          })()}
                          <span className="text-xs text-primary font-medium group-hover:underline flex items-center">
                            Profile <ChevronRight className="size-3" />
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Rooms Category */}
              {searchedRooms.length > 0 && (
                <div className="space-y-1 pt-2">
                  <p className="px-2 text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                    <BedDouble className="size-3" />
                    Rooms ({searchedRooms.length})
                  </p>
                  <div className="space-y-1">
                    {searchedRooms.map((r) => {
                      const roomNum = r.number || (r as any).roomNumber;
                      const roomTenants = tenants.filter(t => String(t.roomNumber) === String(roomNum) && t.status !== 'Left');
                      const cap = Number(r.capacity) || (r.type?.toLowerCase().includes('double') ? 2 : r.type?.toLowerCase().includes('triple') ? 3 : 1);
                      const dbOcc = Number((r as any).current_occupancy ?? r.currentOccupancy ?? 0);
                      const effectiveOccupied = Math.min(
                        cap,
                        r.status === 'Occupied' ? Math.max(roomTenants.length, dbOcc, cap) : Math.max(roomTenants.length, dbOcc)
                      );
                      const vacantCount = Math.max(0, cap - effectiveOccupied);
                      const isFullyOccupied = vacantCount === 0;

                      return (
                        <div
                          key={r.id}
                          onClick={() => {
                            setViewingRoom(r);
                            setGlobalSearch('');
                          }}
                          className="p-2.5 rounded-lg hover:bg-accent cursor-pointer flex items-center justify-between gap-2 transition-colors group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="size-8 rounded-lg bg-secondary flex items-center justify-center font-semibold text-xs shrink-0 group-hover:scale-105 transition-transform">
                              <BedDouble className="size-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-xs sm:text-sm text-foreground truncate group-hover:text-primary">
                                Room #{roomNum}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {r.type || 'Standard'} • ₹{Number(r.price || 0).toLocaleString('en-IN')}/mo • {effectiveOccupied}/{cap} Beds Occupied
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Badge variant={isFullyOccupied ? 'default' : vacantCount === cap ? 'outline' : 'secondary'} className="text-xs">
                              {r.status === 'Maintenance' ? 'Maintenance' : isFullyOccupied ? 'Fully Occupied' : `${vacantCount} Bed${vacantCount > 1 ? 's' : ''} Free`}
                            </Badge>
                            <span className="text-xs text-primary font-medium group-hover:underline flex items-center">
                              Details <ChevronRight className="size-3" />
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* No results state */}
              {searchedTenants.length === 0 && searchedRooms.length === 0 && (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  <Search className="size-8 mx-auto mb-2 opacity-30" />
                  <p className="font-medium text-foreground">No matches found for "{globalSearch}"</p>
                  <p className="mt-0.5">Try searching by tenant name, phone number, or room number like "102".</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Status pills: the few things that need a look, one tap each */}
      <div className="empty:hidden -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {[

          {
            show: pendingClaims.length > 0,
            label: `${pendingClaims.length} payment${pendingClaims.length > 1 ? 's' : ''} to check`,
            tone: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
            onClick: () => claimsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
          },
          {
            show: newApplications > 0,
            label: `${newApplications} new application${newApplications > 1 ? 's' : ''}`,
            tone: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20',
            onClick: () => navigate('/applications'),
          },
          {
            show: openComplaints > 0,
            label: `${openComplaints} open complaint${openComplaints > 1 ? 's' : ''}`,
            tone: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
            onClick: () => navigate('/complaints'),
          },

        ]
          .filter((p) => p.show)
          .map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={p.onClick}
              className={`shrink-0 h-8 px-3.5 rounded-full border text-xs font-medium whitespace-nowrap active:scale-95 transition-transform ${p.tone}`}
            >
              {p.label}
            </button>
          ))}
      </div>

      {/* Tenants' "I've paid" reports waiting for the owner's check */}
      {pendingClaims.length > 0 && (
        <div ref={claimsRef} className="scroll-mt-20 p-3.5 sm:p-4 rounded-2xl border border-amber-500/30 bg-card">
          <PaymentClaimsPanel
            claims={pendingClaims}
            showTenant
            title="Payment screenshots to check"
            onOpenTenant={(tenantId) => {
              const t = tenants.find((x) => String(x.id) === String(tenantId));
              if (t) setViewingTenant(t);
            }}
          />
        </div>
      )}



      {role !== 'tenant' && (
        <PromisedPaymentsCard
          tenants={tenants}
          payments={payments}
          roomHistory={roomHistory}
          onOpenTenant={setViewingTenant}
        />
      )}

      {/* Chart and Recent Tenants */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Suspense fallback={<div className="h-72 rounded-xl border border-border bg-card animate-pulse" />}>
            <RevenueChart month={selectedMonth} />
          </Suspense>
        </div>
        
        <ActivityFeed
          payments={payments}
          complaints={complaints}
          applications={applications}
          tenants={tenants}
          onOpenTenant={setViewingTenant}
        />
      </div>

      {/* ========================================================================= */}
      {/* DRILLDOWN MODAL 1: TOTAL TENANTS */}
      {/* ========================================================================= */}
      <Dialog open={activeModal === 'tenants'} onOpenChange={(open) => !open && setActiveModal(null)}>
        <DialogContent className="owner-drill sm:max-w-2xl max-h-[85vh] flex flex-col p-4 sm:p-6 overflow-hidden">
          <DialogHeader className="space-y-1.5 pr-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="size-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Users className="size-4" />
                </div>
                <DialogTitle className="text-base sm:text-lg font-semibold text-foreground">
                  {scope} tenants ({filteredTenants.length})
                </DialogTitle>
              </div>
              <Button size="sm" variant="outline" className="text-xs h-7 self-start sm:self-auto gap-1 px-2.5" onClick={() => { setActiveModal(null); navigate('/tenants'); }}>
                Manage in Tenants <ExternalLink className="size-3" />
              </Button>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Current includes active tenants and those on notice.
            </DialogDescription>
          </DialogHeader>

          {/* Quick stats & search */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <Input
                placeholder="Search by name, room, phone, or status..."
                value={tenantSearchQuery}
                onChange={(e) => setTenantSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>
            <Choices label="Tenant status" options={['Current','Notice','Former']} value={scope} onChange={setScope} />
          </div>

          <Separator className="my-1.5" />

          {/* Tenant List */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {filteredTenants.length === 0 ? (
              <p className="text-center py-8 text-xs text-muted-foreground">No matching tenants found.</p>
            ) : (
              filteredTenants.map(t => (
                <button type="button" key={t.id} onClick={() => { setActiveModal(null); setViewingTenant(t); }}
                  className="w-full text-left p-3 rounded-xl border border-border bg-card hover:bg-accent/40 transition-colors flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-8 rounded-full bg-secondary flex items-center justify-center font-semibold text-xs shrink-0">
                      {(t.name || 'U').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-xs sm:text-sm text-foreground truncate">{t.name || 'Unknown'}</p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground mt-0.5">
                        <span className="font-medium text-foreground">Room {t.roomNumber || 'N/A'}</span>
                        <span>•</span>
                        <span>₹{Number(t.rentAmount || 0).toLocaleString('en-IN')}/mo</span>
                        {t.phone && (
                          <>
                            <span>•</span>
                            <span className="font-mono text-xs">•••• {t.phone.slice(-4)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={t.status === 'Active' ? 'default' : t.status === 'Notice Period' ? 'secondary' : 'outline'} className="text-xs">
                      {t.status || 'Active'}
                    </Badge>
                  </div>
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* DRILLDOWN MODAL 2: MONTHLY COLLECTION */}
      {/* ========================================================================= */}
      <Dialog open={activeModal === 'collection'} onOpenChange={(open) => !open && setActiveModal(null)}>
        <DialogContent className="owner-drill sm:max-w-2xl max-h-[85vh] flex flex-col p-4 sm:p-6 overflow-hidden">
          <DialogHeader className="space-y-1.5 pr-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="size-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <IndianRupee className="size-4" />
                </div>
                <DialogTitle className="text-base sm:text-lg font-semibold text-foreground">
                  Collection for {formattedMonthName}
                </DialogTitle>
              </div>
              <Button size="sm" variant="outline" className="text-xs h-7 self-start sm:self-auto gap-1 px-2.5" onClick={() => { setActiveModal(null); navigate('/payments'); }}>
                Payments Page <ExternalLink className="size-3" />
              </Button>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Payments allocated to {formattedMonthName}, sorted by receipt date.
            </DialogDescription>
          </DialogHeader>

          {/* Collection Header Banner */}
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">{methodFilter} · billing month</p>
              <p className="text-xl sm:text-2xl font-semibold text-emerald-600 dark:text-emerald-400 font-mono">
                {rupees(receipts.reduce((sum, p) => sum + Number(p.amount || 0), 0))}
              </p>
            </div>
            <Badge variant="secondary" className="font-mono text-xs px-2 py-0.5">
              {receipts.length} {receipts.length === 1 ? 'receipt' : 'receipts'}
            </Badge>
          </div>

          <Separator className="my-1" />
          {paymentTypes.length > 0 && <Choices label="Payment methods" options={['All', ...paymentTypes]} value={methodFilter} onChange={setMethodFilter}/>}
          {/* Payment Transactions List */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {receipts.length === 0 ? (
              <div className="text-center py-10 text-muted-foreground">
                <IndianRupee className="size-8 mx-auto mb-2 opacity-40" />
                <p className="text-xs">No payments recorded yet for {formattedMonthName}.</p>
              </div>
            ) : (
              receipts.map(p => {
                const tenant = tenants.find(t => t.id === p.tenantId);
                return (
                  <div key={p.id} className="p-3 rounded-xl border border-border bg-card flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="size-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-semibold text-xs shrink-0">
                        <IndianRupee className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs sm:text-sm text-foreground truncate">
                          {tenant?.name || 'Tenant #' + p.tenantId}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground mt-0.5">
                          <span className="font-medium text-foreground">Room {tenant?.roomNumber || (tenant as any)?.room_number || 'N/A'}</span>
                          <span>•</span>
                          <span>{p.date ? new Date(p.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'No date'}</span>
                          <span>•</span>
                          <span>{p.method || 'Other'}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-semibold text-sm sm:text-base text-emerald-600 dark:text-emerald-400">
                        +₹{Number(p.amount || 0).toLocaleString('en-IN')}
                      </p>
                      <Badge variant="outline" className="text-xs h-4 py-0 px-1 mt-0.5">
                        {p.type || 'Rent'}
                      </Badge>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* DRILLDOWN MODAL 3: OCCUPANCY & VACANT BEDS */}
      {/* ========================================================================= */}
      <Dialog open={activeModal === 'occupancy'} onOpenChange={(open) => !open && setActiveModal(null)}>
        <DialogContent className="owner-drill sm:max-w-2xl max-h-[85vh] flex flex-col p-4 sm:p-6 overflow-hidden">
          <DialogHeader className="space-y-1.5 pr-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="size-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <PieChart className="size-4" />
                </div>
                <DialogTitle className="text-base sm:text-lg font-semibold text-foreground">
                  Room & Bed Occupancy
                </DialogTitle>
              </div>
              <Button size="sm" variant="outline" className="text-xs h-7 self-start sm:self-auto gap-1 px-2.5" onClick={() => { setActiveModal(null); navigate('/rooms'); }}>
                Manage Rooms <ExternalLink className="size-3" />
              </Button>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Room totals include maintenance rooms. Bed counts exclude them.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 bg-secondary/50 p-4 rounded-2xl">
            <Capacity label="Rooms occupied" used={occupiedRooms} total={totalRooms}/>
            <Capacity label="Beds occupied" used={bedStats.occupiedBeds} total={bedStats.totalBeds}/>
          </div>

          <Separator className="my-1" />

          {/* Room List with Bed Status - Unoccupied First, then Occupied */}
          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            {rooms.length === 0 ? (
              <p className="text-center py-8 text-xs text-muted-foreground">No rooms configured.</p>
            ) : (
              <>
                {/* 1. Unoccupied / Available Rooms Section */}
                {vacantRoomsList.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="size-3.5" />
                        Available Rooms ({vacantRoomsList.length} Rooms • {bedStats.vacantBeds} Free Beds)
                      </p>
                    </div>
                    <div className="space-y-2">
                      {vacantRoomsList.map(({ room, roomNum, roomTenants, cap, vacantCount, isFullyOccupied }) => (
                        <div
                          key={room.id}
                          className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors space-y-2 cursor-pointer group"
                          onClick={() => setViewingRoom(room)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="size-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-semibold text-xs shrink-0">
                                <BedDouble className="size-3.5" />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-xs sm:text-sm text-foreground truncate group-hover:text-emerald-600">
                                  Room {roomNum}
                                </p>
                                <p className="text-xs text-muted-foreground capitalize truncate">
                                  {room.type || 'Standard'} • ₹{Number(room.price || 0).toLocaleString('en-IN')}/mo • {cap} beds total
                                </p>
                              </div>
                            </div>
                            <Badge variant="outline" className="text-xs shrink-0 border-emerald-500/50 text-emerald-600 dark:text-emerald-400 bg-background font-semibold">
                              {vacantCount === cap ? 'All Beds Vacant' : `${vacantCount} Bed${vacantCount > 1 ? 's' : ''} Free`}
                            </Badge>
                          </div>

                          {/* Occupants & Available Beds */}
                          <div className="pl-9 space-y-1 text-xs">
                            {roomTenants.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 text-muted-foreground">
                                <span className="text-xs font-medium text-foreground">Current Occupants:</span>
                                {roomTenants.map((t) => (
                                  <span key={t.id} className="bg-secondary px-1.5 py-0.5 rounded text-xs font-medium text-foreground">
                                    {t.name}
                                  </span>
                                ))}
                              </div>
                            )}
                            <p className="text-emerald-600 dark:text-emerald-400 font-medium text-xs flex items-center gap-1">
                              <CheckCircle2 className="size-3 shrink-0" />
                              {vacantCount} bed{vacantCount > 1 ? 's' : ''} ready for immediate booking
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. Fully Occupied Rooms Section */}
                {occupiedRoomsList.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <div className="flex items-center justify-between px-1">
                      <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <Users className="size-3.5" />
                        Fully Occupied Rooms ({occupiedRoomsList.length})
                      </p>
                    </div>
                    <div className="space-y-2">
                      {occupiedRoomsList.map(({ room, roomNum, roomTenants, cap }) => (
                        <div
                          key={room.id}
                          className="p-3 rounded-xl border border-border bg-card hover:bg-accent/40 transition-colors space-y-2 cursor-pointer group"
                          onClick={() => setViewingRoom(room)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="size-7 rounded-lg bg-secondary flex items-center justify-center font-semibold text-xs shrink-0">
                                <BedDouble className="size-3.5" />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-xs sm:text-sm text-foreground truncate group-hover:text-primary">
                                  Room {roomNum}
                                </p>
                                <p className="text-xs text-muted-foreground capitalize truncate">
                                  {room.type || 'Standard'} • {cap} beds total
                                </p>
                              </div>
                            </div>
                            <Badge variant="default" className="text-xs shrink-0">
                              Fully Occupied
                            </Badge>
                          </div>

                          {/* Occupants */}
                          <div className="pl-9 space-y-1 text-xs">
                            <div className="flex flex-wrap items-center gap-1 text-muted-foreground">
                              <span className="text-xs font-medium text-foreground">Tenants:</span>
                              {roomTenants.map((t) => (
                                <span key={t.id} className="bg-secondary px-1.5 py-0.5 rounded text-xs font-medium text-foreground">
                                  {t.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* DRILLDOWN MODAL 4: PENDING DUES & WHATSAPP REMINDERS */}
      {/* ========================================================================= */}
      <Dialog open={activeModal === 'dues'} onOpenChange={(open) => !open && setActiveModal(null)}>
        <DialogContent className="owner-drill sm:max-w-2xl max-h-[85vh] flex flex-col p-4 sm:p-6 overflow-hidden">
          <DialogHeader className="space-y-1.5 pr-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="size-7 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertCircle className="size-4" />
                </div>
                <DialogTitle className="text-base sm:text-lg font-semibold text-foreground">
                  Pending Dues ({formattedMonthName})
                </DialogTitle>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <Badge variant="destructive" className="font-mono text-xs px-2 py-0.5">
                  ₹{totalDues.toLocaleString('en-IN')} Pending
                </Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDuesExportOpen(true)}
                  className="h-8 px-3 text-xs font-semibold gap-1.5"
                >
                  <Download className="size-3.5" />
                  Export PDF
                </Button>
              </div>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Balances through {formattedMonthName}. WhatsApp reminders include a payment link.
            </DialogDescription>
          </DialogHeader>

          <p className="text-sm">This month {rupees(totalDues - previous)} · Earlier {rupees(previous)}</p>
          <Choices label="Outstanding balances" options={['All','Partial','Earlier','Follow-up']} value={dueFilter} onChange={setDueFilter}/>

          <Separator className="my-1" />

          {/* Unpaid Tenant List with Action Buttons */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {visibleDues.length === 0 ? (
              <div className="text-center py-10 text-muted-foreground">
                <CheckCircle2 className="size-8 mx-auto mb-2 text-emerald-500" />
                <p className="text-sm font-semibold text-foreground">No matching balances</p>
                <p className="text-xs text-muted-foreground mt-0.5">No dues match this filter for {formattedMonthName}.</p>
              </div>
            ) : (
              visibleDues.map(t => (
                <div key={t.id} className="p-3 sm:p-3.5 rounded-xl border border-border bg-card space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="size-8 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center font-semibold text-xs shrink-0">
                        {(t.name || 'U').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-semibold text-xs sm:text-sm text-foreground truncate">{t.name || 'Unknown'}</p>
                          {t.followup_label && (
                            <Badge variant="secondary" className="text-xs h-4 px-1.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                              Call: {t.followup_label}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                          <span className="font-medium text-foreground">Room {t.roomNumber || 'N/A'}</span>
                          <span>•</span>
                          <span>Rent: ₹{Number(t.rentAmount || 0).toLocaleString('en-IN')}</span>
                          <span>•</span>
                          <span>Paid: <strong className="text-emerald-600">₹{t.paidThisMonth.toLocaleString('en-IN')}</strong></span>
                        </p>
                        {t.notes && (
                          <p className="text-xs text-muted-foreground italic mt-0.5 line-clamp-2">{t.notes}</p>
                        )}
                      </div>
                    </div>
                    {t.phone && <a className="text-sm p-2 underline" href={'tel:' + t.phone}>Call</a>}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-border/60">
                    <button
                      type="button"
                      onClick={() => setBreakdownTarget({ tenant: t, summary: t.summary })}
                      className="text-left group"
                      title="Click to see month-by-month breakdown"
                    >
                      <p className="text-xs font-semibold tracking-wider text-muted-foreground">
                        Due Amount {t.summary.previousPendingTotal > 0 ? '(Incl. Prev Months)' : ''}
                      </p>
                      <p className="font-mono font-semibold text-sm sm:text-base text-destructive underline decoration-dotted underline-offset-2 group-hover:opacity-80">
                        ₹{t.dueAmount.toLocaleString('en-IN')} ▾
                      </p>
                      {t.summary.previousPendingTotal > 0 && (
                        <p className="text-xs text-muted-foreground font-mono">
                          ₹{t.summary.currentMonthBalance.toLocaleString('en-IN')} cur + ₹{t.summary.previousPendingTotal.toLocaleString('en-IN')} prev
                        </p>
                      )}
                    </button>

                    <Button
                      size="sm"
                      onClick={() => handleSendWhatsAppReminder(t)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-8 px-3 gap-1.5 shadow-sm shrink-0"
                    >
                      <MessageCircle className="size-3.5 fill-white text-emerald-600" />
                      Send WhatsApp
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Global Modals for Profile and Room View */}
      <TenantDetailsModal
        isOpen={!!viewingTenant}
        onClose={() => setViewingTenant(null)}
        tenant={viewingTenant}
      />

      <RoomDetailsModal
        isOpen={!!viewingRoom}
        onClose={() => setViewingRoom(null)}
        room={viewingRoom}
        tenants={tenants}
        onSelectTenant={(t) => {
          setViewingRoom(null);
          setViewingTenant(t);
        }}
      />

      <PendingDuesExportSheet
        open={duesExportOpen}
        onOpenChange={setDuesExportOpen}
        tenants={tenants}
        payments={payments}
        roomHistory={roomHistory}
        selectedMonth={selectedMonth}
      />

      <PendingBreakdownModal
        isOpen={!!breakdownTarget}
        onClose={() => setBreakdownTarget(null)}
        tenant={breakdownTarget?.tenant || null}
        selectedMonth={selectedMonth}
        summary={breakdownTarget?.summary || null}
        onOpenProfile={(t) => {
          setActiveModal(null);
          setViewingTenant(t);
        }}
      />
    </div>
  );
};

export default Dashboard;
