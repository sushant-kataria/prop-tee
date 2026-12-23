import FlipCard, { BackLine, FlipHint } from '../components/FlipCard';
import CollectToday from '../components/CollectToday';
import { useToday } from '../components/RentDates';
import { rentDatesText } from '../lib/collectToday';
import BillingMonthPicker from '../components/BillingMonthPicker';
import RecordPaymentModal from '../components/RecordPaymentModal';
import AddTenantModal from '../components/AddTenantModal';
import React, { useState, useEffect, useMemo, Suspense, lazy } from 'react';
import { ChevronRight, Download, Search, X, Users, BedDouble, IndianRupee, CheckCircle2, MessageCircle, AlertCircle, Sparkles, ArrowRight, Phone, Loader2 } from 'lucide-react';
import { Amount, Trend, OwnerSheet, Entry } from '../components/OwnerWorkspace';
import { feedback } from '../lib/feedback';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Choices, rupees } from '../components/OwnerInsights';

// The chart library is large, so it loads after the rest of the home screen.
const RevenueChart = lazy(() => import('../components/RevenueChart'));
import TenantDetailsModal from '../components/TenantDetailsModal';
import PaymentClaimsPanel from '../components/PaymentClaimsPanel';
import RoomDetailsModal from '../components/RoomDetailsModal';
import PendingBreakdownModal from '../components/PendingBreakdownModal';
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

import { Badge } from '@/components/ui/badge';

import { toast } from '../lib/toast';
import { PageSkeleton } from '@/components/ui/skeleton';

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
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
  const today = new Date();
  const thisMonth = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2,'0');
  const [selectedMonth, setSelectedMonth] = useState(thisMonth); // YYYY-MM

  // Drilldown Modal States
  const [activeModal, setActiveModal] = useState<'tenants' | 'collection' | 'occupancy' | 'dues' | null>(null);
  const [tenantSearchQuery, setTenantSearchQuery] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  useEffect(() => {
    const toggle = () => setFindOpen(open => !open);
    window.addEventListener('owner-find', toggle);
    return () => window.removeEventListener('owner-find', toggle);
  }, []);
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

  // Everyone's promised day and usual rent day, for the lists opened from the home cards.
  const rentDay = useToday();
  const rentDates = useMemo(() => new Map(tenants.filter(t => t.status !== 'Left')
    .map(t => [t.id, rentDatesText(t, payments, roomHistory, rentDay)])), [tenants, payments, roomHistory, rentDay]);

  const isLoading = l1 || l2 || l3 || l4 || l5;

  const formattedMonthName = useMemo(() => {
    try {
      return new Date(selectedMonth + '-01T12:00:00').toLocaleString('default', { month: 'long', year: 'numeric' });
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
  const [review, setReview] = useState(false);
  const [scope, setScope] = useState('Current');
  const [dueFilter, setDueFilter] = useState('All');
  const [methodFilter, setMethodFilter] = useState('All');
  React.useEffect(() => {
    setReview(false);
    setScope('Current');
    setTenantSearchQuery('');
    setMethodFilter('All');
    setDueFilter('All');
  }, [activeModal, selectedMonth]);
  const paymentTypes = [...new Set(currentMonthPayments.map(p => p.method || 'Other'))];
  const receipts = currentMonthPayments.filter(p => methodFilter === 'All' || (p.method || 'Other') === methodFilter);
  const visibleDues = unpaidTenantsList.filter(t => {
    if (dueFilter === 'This month') return t.summary.currentMonthBalance > 0;
    if (dueFilter === 'Partial') return t.paidThisMonth > 0 && t.summary.currentMonthBalance > 0;
    if (dueFilter === 'Earlier') return t.summary.previousPendingTotal > 0;
    if (dueFilter === 'Follow-up') return t.followup_date || t.followup_label;
    return true;
  });
  const previous = unpaidTenantsList.reduce((sum,t) => sum + t.summary.previousPendingTotal, 0);
  const filteredTenants = useMemo(() => {
    const scoped = scope === 'All' ? tenants : tenants.filter(t => scope === 'Former' ? t.status === 'Left'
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

  const close = () => setActiveModal(null);
  const go = (path: string) => { close(); navigate(path); };
  const receiptDays = new Map<string, Payment[]>();
  for (const payment of receipts) {
    const day = payment.date?.slice(0,10) || '';
    if (!receiptDays.has(day)) receiptDays.set(day, []);
    receiptDays.get(day)!.push(payment);
  }
  const notice = tenants.filter(t => t.status === 'Notice Period').length;
  const monthName = new Date(selectedMonth + '-01T12:00:00').toLocaleString('en-IN',{month:'long'});
  // The backs of the home cards.
  const open = (modal: 'collection' | 'tenants' | 'occupancy') => { feedback(); setActiveModal(modal); };
  const collectedBack = () => {
    const sum = (list: Payment[]) => list.reduce((total, p) => total + (Number(p.amount) || 0), 0);
    const upi = sum(currentMonthPayments.filter(p => /upi/i.test(p.method || '')));
    const cash = sum(currentMonthPayments.filter(p => /cash/i.test(p.method || '')));
    const other = monthlyRevenue - upi - cash;
    const toCome = unpaidTenantsList.reduce((total, t) => total + t.summary.currentMonthBalance, 0);
    const rentIn = sum(currentMonthPayments.filter(p => (p.type || 'Rent') === 'Rent'));
    const all = monthlyRevenue + toCome || 1;
    return <>
      <h3>{rentIn + toCome > 0 ? Math.floor(rentIn / (rentIn + toCome) * 100) + `% of ${monthName} rent is in` : `No ${monthName} rent yet`}</h3>
      <div className="flip-split" aria-hidden="true"><i style={{ width: upi / all * 100 + '%' }}/><i style={{ width: cash / all * 100 + '%' }}/></div>
      <div>
        <BackLine label="UPI" value={rupees(upi)}/>
        <BackLine label="Cash" value={rupees(cash)}/>
        {other > 0 && <BackLine label="Other" value={rupees(other)}/>}
        <BackLine label="Still to come" value={rupees(toCome)}/>
      </div>
    </>;
  };
  const tenantsBack = () => <>
    <h3>Rent up to {monthName}</h3>
    <div>
      <BackLine label="Fully paid" value={totalTenants - unpaidTenantsList.length}/>
      <BackLine label="Still owe" value={unpaidTenantsList.length} tone="amber"/>
    </div>
  </>;
  const occupancyBack = () => {
    const shown = vacantRoomsList.slice(0, vacantRoomsList.length > 4 ? 3 : 4);
    return <>
      <h3>{vacantRoomsList.length ? 'Free beds' : 'No free beds'}</h3>
      <div>
        {shown.map(r => <BackLine key={String(r.room.id ?? r.roomNum)} label={'Room ' + r.roomNum} value={r.vacantCount}/>)}
        {vacantRoomsList.length > shown.length && <small>and {vacantRoomsList.length - shown.length} more rooms</small>}
      </div>
    </>;
  };
  if (isLoading) return <PageSkeleton />;

  return (
    <div className="space-y-4 pb-8">
      <div>
        <h1>{monthName} overview</h1>
        <div className="flex items-center gap-2 mt-2 overview-date">
          <span className="mr-auto text-sm text-muted-foreground">{selectedMonth === thisMonth ? 'Month to date' : 'Billing month'}</span>
          <div>
            <BillingMonthPicker value={selectedMonth} max={thisMonth} onChange={setSelectedMonth} />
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

      {findOpen && <div className="relative ">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            autoFocus placeholder="Find a tenant or room"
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
          <div className="absolute top-full left-0 right-0 z-40 mt-1.5 bg-background/95 backdrop-blur-md rounded-xl border border-border shadow-2xl overflow-hidden animate-in fade-in-50 zoom-in-95 max-h-[75vh] flex flex-col">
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
      </div>}
      <FlipHint/>
      {role !== 'tenant' && <CollectToday tenants={tenants} payments={payments} roomHistory={roomHistory} onOpenTenant={setViewingTenant}/>}
      <section aria-label="Property overview" className="overview">
        <FlipCard name="Collected" back={collectedBack} backClassName="pine" onOpen={() => open('collection')}>
        <button type="button" aria-label="Collections" className="figure pine" onClick={() => open('collection')}>
          <span className="kicker">Collected · billing month</span>
          <strong><Amount value={monthlyRevenue}/></strong>
          <small>{currentMonthPayments.length} {currentMonthPayments.length === 1 ? 'payment' : 'payments'} · View collection ›</small>
        </button>
        </FlipCard>
        <button type="button" aria-label="Outstanding dues" className="paper due-line" onClick={() => { feedback(); setActiveModal('dues'); }}>
          <span><b>Outstanding dues</b><small>Current rent + earlier arrears</small></span>
          <b className="amber"><Amount value={totalDues}/></b>
        </button>
        <div className="overview-pair">
          <FlipCard name="Current tenants" back={tenantsBack} backClassName="sage" onOpen={() => open('tenants')}>
          <button type="button" className="paper" onClick={() => open('tenants')}>
            Current tenants <ChevronRight/><strong>{totalTenants}</strong>
            <small>{activeTenantsList.length} active · {notice} on notice</small>
          </button>
          </FlipCard>
          <FlipCard name="Room occupancy" back={occupancyBack} backClassName="sage" onOpen={() => open('occupancy')}>
          <button type="button" className="paper" onClick={() => open('occupancy')}>
            Room occupancy <ChevronRight/><strong>{totalRooms ? occupancyRate + '%' : '—'}</strong>
            <small>{occupiedRooms}/{totalRooms} rooms · {bedStats.vacantBeds} beds free</small>
          </button>
          </FlipCard>
        </div>
        <Trend key={selectedMonth} month={selectedMonth} payments={payments}/>
      </section>
      {role === 'owner' && <div className="flex gap-2">
        <button type="button" className="rounded-full bg-primary text-primary-foreground h-11 px-4 flex-1 sm:flex-none text-sm font-semibold" onClick={() => setQuickAction('pay')}>Record payment</button>
        <button type="button" className="rounded-full bg-card border border-border h-11 px-4 flex-1 sm:flex-none text-sm font-semibold" onClick={() => setQuickAction('add')}>Add tenant</button>
        {quickAction === 'pay' && <RecordPaymentModal isOpen tenantsList={tenants} defaultMonth={selectedMonth} onClose={() => setQuickAction(null)}/>}
        {quickAction === 'add' && <AddTenantModal isOpen onClose={() => setQuickAction(null)}/>}
      </div>}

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

      <OwnerSheet tag="People" title="Current tenants" open={activeModal === 'tenants'} close={close}
        description={totalTenants + ' current · ' + (tenants.length-totalTenants) + ' former · ' + tenants.length + ' all-time records'}
        footer={<button onClick={() => go('/tenants')}>Manage in Tenants</button>}>
        <Choices label="Tenant status" options={['Current','Notice','Former','All']} value={scope} onChange={setScope}/>
        <Input className="h-11 rounded-2xl bg-card" aria-label="Search residents" placeholder="Search name, room or phone"
          value={tenantSearchQuery} onChange={e => setTenantSearchQuery(e.target.value)}/>
        <h3 className="list-heading">{scope} residents <span>{filteredTenants.length} shown</span></h3>
        <div className="paper entries">
          {filteredTenants.map(t => <Entry key={t.id} initial title={t.name || 'Resident'} amount={t.status}
            detail={'Room ' + (t.roomNumber || '—') + ' · ' + rupees(Number(t.rentAmount || 0)) + '/month'} dates={rentDates.get(t.id)}
            onClick={() => { close(); setViewingTenant(t); }}/>)}
          {!filteredTenants.length && <p>No matching residents.</p>}
        </div>
      </OwnerSheet>

      <OwnerSheet tag="Money" title="Monthly collection" open={activeModal === 'collection'} close={close}
        description={'Payments allocated to ' + formattedMonthName}
        footer={<button onClick={() => go('/payments')}>Open Payments</button>}>
        <div className="figure pine">
          <span className="kicker">{methodFilter === 'All' ? 'Total received' : methodFilter}</span>
          <strong><Amount value={receipts.reduce((sum,p) => sum + Number(p.amount || 0),0)}/></strong>
          <small>{receipts.length} {receipts.length === 1 ? 'transaction' : 'transactions'} · grouped by receipt date</small>
        </div>
        {paymentTypes.length > 1 && <Choices label="Payment methods" options={['All', ...paymentTypes]} value={methodFilter} onChange={setMethodFilter}/>}
        {[...receiptDays].map(([day, items]) => <div key={day}>
          <h3 className="list-heading">{day ? new Date(day + 'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'}) : 'Undated'}
            <span>{rupees(items.reduce((sum,p) => sum + Number(p.amount || 0),0))}</span>
          </h3>
          <div className="paper entries">
            {items.map(p => <Entry key={p.id} initial title={tenants.find(t => String(t.id) === String(p.tenantId))?.name || p.tenantName || 'Resident'}
              detail={[p.method || 'Other',p.type,p.room_number && 'Room '+p.room_number].filter(Boolean).join(' · ')}
              amount={'+' + rupees(Number(p.amount))}/>)}
          </div>
        </div>)}
        {!receipts.length && <p>No payments recorded for this selection.</p>}
      </OwnerSheet>

      <OwnerSheet tag="Rooms & beds" title="Occupancy" open={activeModal === 'occupancy'} close={close}
        description="Live availability · bed counts exclude maintenance rooms"
        footer={<button onClick={() => go('/rooms')}>Manage Rooms</button>}>
        <div className="figure sage"><span className="kicker">Ready to book</span>
          <strong>{bedStats.vacantBeds} {bedStats.vacantBeds === 1 ? 'bed' : 'beds'}</strong>
          <small>Across {vacantRoomsList.length} rooms with space</small>
        </div>
        <div className="paper split">
          <div><span className="kicker">Room occupancy</span><b>{totalRooms ? occupancyRate + '%' : '—'}</b><small>{occupiedRooms} of {totalRooms} rooms</small></div>
          <div><span className="kicker">Bed occupancy</span><b>{bedStats.totalBeds ? Math.round(100*bedStats.occupiedBeds/bedStats.totalBeds)+'%' : '—'}</b><small>{bedStats.occupiedBeds} of {bedStats.totalBeds} beds</small></div>
        </div>
        {[vacantRoomsList, occupiedRoomsList].map((group,i) => <div key={i}>
          <h3 className="list-heading">{i ? 'Fully occupied' : 'Rooms with availability'}<span>{group.length} rooms</span></h3>
          <div className="paper entries">
            {group.map(({room,roomNum,cap,vacantCount}) => <Entry key={room.id} title={'Room '+roomNum}
              detail={room.type + ' · ' + rupees(Number(room.price || 0)) + ' per bed'}
              amount={vacantCount ? vacantCount + ' free' : 'Full'} note={(cap-vacantCount)+'/'+cap+' occupied'}
              onClick={() => setViewingRoom(room)}/>)}
            {!group.length && <p>No rooms in this group.</p>}
          </div>
        </div>)}
      </OwnerSheet>

      <OwnerSheet tag="Rent follow-up" title="Outstanding dues" open={activeModal === 'dues'} close={close}
        description={'Current residents · through ' + formattedMonthName}
        footer={<><button onClick={() => setDuesExportOpen(true)}>Export PDF</button>
          <button onClick={() => setReview(!review)}>{review ? 'View balances' : 'Review reminders'}</button></>}>
        <div className="figure sand"><span className="kicker">Total pending</span>
          <strong><Amount value={totalDues}/></strong><small>{unpaidTenantsList.length} residents with a remaining balance</small>
        </div>
        <div className="paper split">
          <div><small>{monthName} rent</small><b>{rupees(totalDues - previous)}</b></div>
          <div><small>Earlier months</small><b>{rupees(previous)}</b></div>
        </div>
        <Choices label="Outstanding balances" options={['All','This month','Earlier','Partial','Follow-up']} value={dueFilter} onChange={setDueFilter}/>
        <h3 className="list-heading">Residents with dues<span>{review ? 'Individual reminders' : 'Tap a balance'}</span></h3>
        {review && <p className="text-sm">Review each message in WhatsApp before sending. It includes a payment link.</p>}
        <div className="paper entries">
          {visibleDues.map(t => <div key={t.id}>
            <Entry initial title={t.name} detail={'Room '+t.roomNumber+' · '+((!t.followup_date && t.followup_label) || (t.paidThisMonth ? 'Paid '+rupees(t.paidThisMonth) : 'No payment yet'))}
              dates={selectedMonth === thisMonth ? rentDates.get(t.id) : undefined} amount={rupees(t.dueAmount)} note={t.summary.previousPendingTotal > 0 ? 'Includes arrears' : monthName+' rent'}
              onClick={() => setBreakdownTarget({tenant:t,summary:t.summary})}/>
            {review && <div className="pb-3 text-sm">
              {t.notes && <p className="mb-2">{t.notes}</p>}
              <div className="flex justify-between items-center">
                {t.phone && <a href={'tel:'+t.phone} className="underline p-2">Call</a>}
                <button className="rounded-full bg-primary text-primary-foreground px-4 py-3" onClick={() => handleSendWhatsAppReminder(t)}>Open WhatsApp</button>
              </div>
            </div>}
          </div>)}
          {!visibleDues.length && <p>No balances match this filter.</p>}
        </div>
      </OwnerSheet>

      {/* Global Modals for Profile and Room View */}
      <TenantDetailsModal
        ledger={{ month: selectedMonth, payments, moves: roomHistory }}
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
          close();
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
