import React, { useState, useEffect, useMemo } from 'react';
import { Search, MessageCircle, Trash2, UserPlus, X, Edit2, Calendar } from 'lucide-react';
import { useSupabase } from '../hooks/useSupabase';
import { useAuth } from '../context/AuthContext';
import { apiRequest, invalidateTables } from '../lib/api';
import AddTenantModal from '../components/AddTenantModal';
import EditTenantModal from '../components/EditTenantModal';
import TenantDetailsModal from '../components/TenantDetailsModal';
import { Tenant, Payment, RoomHistoryEntry } from '../types';
import { createInvitation, generateInvitationLink } from '../lib/invitations';
import PasswordDeleteModal from '../components/PasswordDeleteModal';
import PendingBreakdownModal from '../components/PendingBreakdownModal';
import {
  computeTenantBalanceSummary,
  formatBillingMonthShort,
  getPaymentBillingMonth,
  TenantBalanceSummary,
} from '../lib/balances';

const formatMonthLabel = formatBillingMonthShort;

const Tenants: React.FC = () => {
  const { data: tenants, loading, setData: setTenants } = useSupabase<Tenant>('tenants');
  const { data: payments } = useSupabase<Payment>('payments');
  const { data: roomHistory } = useSupabase<RoomHistoryEntry>('room_history');
  const { isDemo } = useAuth();
  
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);
  const [viewingTenant, setViewingTenant] = useState<Tenant | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<{show: boolean, tenant: Tenant | null}>({show: false, tenant: null});
  const [settingsData, setSettingsData] = useState<any>(null);
  
  const [rentFilter, setRentFilter] = useState<'All' | 'Paid' | 'Pending' | 'Overdue'>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Notice Period' | 'Left'>('All');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [breakdownTarget, setBreakdownTarget] = useState<{ tenant: Tenant; summary: TenantBalanceSummary } | null>(null);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    payments.forEach((p) => {
      const bm = getPaymentBillingMonth(p);
      if (bm) set.add(bm);
    });
    roomHistory.forEach((h) => {
      if (h.billing_month) set.add(h.billing_month);
    });
    set.add(new Date().toISOString().slice(0, 7));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payments, roomHistory]);

  const latestPaidMonth = useMemo(() => {
    const paidMonths = new Set<string>();
    payments.forEach((p) => {
      const bm = getPaymentBillingMonth(p);
      if (bm) paidMonths.add(bm);
    });
    const sorted = Array.from(paidMonths).sort((a, b) => b.localeCompare(a));
    return sorted[0] || new Date().toISOString().slice(0, 7);
  }, [payments]);

  useEffect(() => {
    if (!selectedMonth && latestPaidMonth) {
      setSelectedMonth(latestPaidMonth);
    }
  }, [latestPaidMonth, selectedMonth]);

  const activeMonth = selectedMonth || latestPaidMonth || new Date().toISOString().slice(0, 7);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const res = await apiRequest<{ data: any }>('/admin/table?name=settings');
        if (res?.data) {
          setSettingsData(res.data);
        }
      } catch (err) {
        console.error('Error fetching settings:', err);
      }
    };

    fetchSettings();
  }, []);

  const handleDeleteClick = (tenant: Tenant, e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (isDemo) {
      alert("Action Restricted: You are in Demo Mode.");
      return;
    }

    if (!tenant.id) {
      alert("Error: Tenant ID is missing.");
      return;
    }

    setDeleteConfirm({show: true, tenant});
  };

  const confirmDelete = async () => {
    const tenant = deleteConfirm.tenant;
    setDeleteConfirm({show: false, tenant: null});
    
    if (!tenant || !tenant.id) return;

    try {
      await apiRequest(`/admin/tenants/${tenant.id}`, {
        method: 'DELETE',
      });
      setTenants(prev => prev.filter(t => t.id !== tenant.id));
      invalidateTables('tenants', 'rooms', 'payments', 'complaints', 'applications');
      alert(`✅ ${tenant.name} has been deleted successfully.`);
    } catch (e: any) {
      console.error("❌ Delete failed:", e);
      alert(e.message || "Failed to delete tenant. Please check your connection or permissions.");
    }
  };

  const handleToggleRentStatus = async (tenant: Tenant, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDemo) return alert("Rent status cannot be changed in Demo Mode.");
    if (!tenant.id) return;
    
    const newStatus = tenant.rentStatus === 'Paid' ? 'Pending' : 'Paid';
    const prevStatus = tenant.rentStatus;

    setTenants(prev => prev.map(t => t.id === tenant.id ? { ...t, rentStatus: newStatus } : t));

    try {
      await apiRequest(`/admin/tenants/${tenant.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          rentStatus: newStatus,
          recordPayment: newStatus === 'Paid',
        }),
      });
      invalidateTables('tenants', 'payments');
    } catch (e: any) {
      console.error("Status update failed", e);
      setTenants(prev => prev.map(t => t.id === tenant.id ? { ...t, rentStatus: prevStatus } : t));
    }
  };

  const handleInvite = async (tenant: Tenant, e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (isDemo) {
      alert("Action Restricted: You are in Demo Mode.");
      return;
    }
  
    if (!tenant.id) {
      alert("Error: Tenant ID is missing.");
      return;
    }
  
    // Validate phone number first
    let cleanPhone = tenant.phone ? tenant.phone.replace(/\D/g, '') : '';
    if (cleanPhone.length === 10) {
      cleanPhone = '91' + cleanPhone;
    }
  
    if (!cleanPhone || cleanPhone.length < 10) {
      alert("❌ Invalid phone number. Please update the tenant's phone number first.");
      return;
    }
  
    try {
      // Create or reuse recent invitation via server API
      const invitation = await createInvitation(
        tenant.id,
        tenant.email,
        tenant.name
      );
      
      const inviteLink = generateInvitationLink(invitation.token);
      console.log('🔗 Invitation link:', inviteLink);

      // Construct WhatsApp message
      const pgName = settingsData?.pgName || 'AshirwadPG';
      const managerName = settingsData?.managerName || 'Property Manager';
      const managerPhone = settingsData?.managerPhone || '';

      const message = 
`Hi ${tenant.name}! 👋

Welcome to *${pgName}*!

🏠 *Your Room Details:*
Room Number: *${tenant.roomNumber || 'TBA'}*
Monthly Rent: *₹${tenant.rentAmount.toLocaleString()}*

📱 *Setup Your Tenant Account:*
Click this link to activate your account:
${inviteLink}

⏰ This link expires in 7 days.

For any queries, contact:
${managerName}${managerPhone ? `\n📞 ${managerPhone}` : ''}`;

      // Create WhatsApp URL
      const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
      
      console.log('📱 Opening WhatsApp for:', cleanPhone);
      
      // Open WhatsApp
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      
      // Show success message
      setTimeout(() => {
        alert(
          `✅ Invitation created successfully!\n\n` +
          `📱 WhatsApp should open with the message.\n\n` +
          `If WhatsApp didn't open, share this link:\n${inviteLink}`
        );
      }, 500);
      
    } catch (error: any) {
      console.error('❌ Error creating invitation:', error);
      alert(`❌ Failed to create invitation.\n\nError: ${error.message}\n\nPlease try again.`);
    }
  };

  const activeMonthHasSnapshot = useMemo(
    () => roomHistory.some((h) => h.billing_month === activeMonth),
    [roomHistory, activeMonth]
  );

  const getTenantMonthSummary = (t: Tenant) => {
    const summary = computeTenantBalanceSummary(t, activeMonth, payments, roomHistory);
    const monthHist = roomHistory.filter(
      (h) => h.billing_month === activeMonth && String(h.tenant_id) === String(t.id)
    );
    const notPresentInMonth =
      activeMonthHasSnapshot &&
      monthHist.length === 0 &&
      summary.currentMonthPaid === 0 &&
      summary.currentMonthExpected === 0;
    const monthRoomNumber =
      monthHist.find((h) => h.event_type === 'Stay' || h.event_type === 'Moved Out')?.room_number ||
      monthHist[0]?.room_number ||
      t.roomNumber;
    const effectiveRentStatus: 'Paid' | 'Pending' | 'Overdue' | 'NotInMonth' = notPresentInMonth && summary.totalPending === 0
      ? 'NotInMonth'
      : summary.totalPending === 0
      ? 'Paid'
      : t.rentStatus === 'Overdue'
      ? 'Overdue'
      : 'Pending';

    return {
      ...summary,
      paidAmount: summary.currentMonthPaid,
      expectedRent: summary.currentMonthExpected,
      pendingBalance: summary.totalPending,
      effectiveRentStatus,
      monthRoomNumber,
      notPresentInMonth,
    };
  };

  const filteredTenants = tenants.filter(t => {
    const matchesSearch = 
      t.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
      (t.roomNumber && t.roomNumber.includes(searchTerm)) ||
      (t.phone && t.phone.includes(searchTerm));
    
    const matchesStatus =
      statusFilter === 'All'
        ? t.status !== 'Left' || roomHistory.some((h) => h.billing_month === activeMonth && String(h.tenant_id) === String(t.id))
        : t.status === statusFilter;
    const { effectiveRentStatus } = getTenantMonthSummary(t);
    const matchesRent = rentFilter === 'All' || effectiveRentStatus === rentFilter;

    return matchesSearch && matchesStatus && matchesRent;
  });

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Tenants</h1>
          <p className="text-sm text-muted-foreground">
            Manage tenants & pending balances for <span className="font-semibold text-foreground">{formatMonthLabel(activeMonth)}</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative inline-flex items-center">
            <Calendar className="w-4 h-4 text-muted-foreground absolute left-3 pointer-events-none" />
            <select
              value={activeMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="h-9 pl-9 pr-3 text-sm font-medium bg-card border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              title="Switch Rent Month"
            >
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMonthLabel(ym)}
                </option>
              ))}
            </select>
          </div>
          <button 
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-md text-sm font-medium hover:bg-primary/90 transition-colors shadow-sm"
          >
            <UserPlus className="w-4 h-4" />
            Add Tenant
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 p-1 bg-secondary/30 rounded-lg w-fit">
        {['All', 'Paid', 'Pending', 'Overdue'].map((filter) => (
          <button
            key={filter}
            onClick={() => setRentFilter(filter as any)}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
              rentFilter === filter 
                ? 'bg-background shadow text-foreground' 
                : 'text-muted-foreground hover:bg-background/50 hover:text-foreground'
            }`}
          >
            {filter}
          </button>
        ))}
      </div>

      <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col sm:flex-row gap-4 justify-between items-center bg-secondary/20">
          <div className="relative w-full sm:w-72 group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground group-focus-within:text-foreground transition-colors" />
            <input 
              type="text" 
              placeholder="Search name, room, phone..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-ring transition-all"
            />
          </div>
          
          <div className="flex gap-2 w-full sm:w-auto items-center">
            <select 
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="h-9 px-3 text-sm bg-background border border-border rounded-md focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer w-full sm:w-auto"
            >
              <option value="All">All Status</option>
              <option value="Active">Active</option>
              <option value="Notice Period">Notice Period</option>
              <option value="Left">Left</option>
            </select>
            
            {(statusFilter !== 'All' || rentFilter !== 'All') && (
              <button 
                onClick={() => { setStatusFilter('All'); setRentFilter('All'); }} 
                className="p-2 hover:bg-accent rounded-md text-muted-foreground"
                title="Clear Filters"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Mobile View: Clean Card List */}
        <div className="block sm:hidden divide-y divide-border">
          {filteredTenants.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              {loading ? 'Loading...' : 'No tenants found.'}
            </div>
          ) : (
            filteredTenants.map((tenant) => {
              const summary = getTenantMonthSummary(tenant);
              const { paidAmount, expectedRent, pendingBalance, previousPendingTotal, currentMonthBalance, effectiveRentStatus, monthRoomNumber } = summary;
              return (
              <div 
                key={tenant.id}
                onClick={() => setViewingTenant(tenant)}
                className="p-3.5 flex flex-col gap-2.5 hover:bg-muted/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {tenant.photo ? (
                      <img src={tenant.photo} alt={tenant.name} className="size-8 rounded-full object-cover border border-border shrink-0" />
                    ) : (
                      <div className="size-8 rounded-full bg-secondary text-foreground flex items-center justify-center font-bold text-xs shrink-0">
                        {tenant.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-xs text-foreground truncate">
                        {tenant.name}
                        {tenant.status === 'Left' && (
                          <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground font-medium">Left</span>
                        )}
                      </p>
                      <p className="text-[10px] text-muted-foreground font-mono">{tenant.phone || 'No phone'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono font-bold bg-secondary/80 px-2 py-0.5 rounded border border-border">
                      Room {monthRoomNumber || 'N/A'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-border/50 text-xs">
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={(e) => handleToggleRentStatus(tenant, e)}
                      title={effectiveRentStatus === 'Paid' ? 'Mark as Pending' : 'Mark as Paid'}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        effectiveRentStatus === 'Paid' ? 'bg-foreground' : 'bg-muted-foreground/40'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none inline-block size-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
                          effectiveRentStatus === 'Paid' ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <div className="flex flex-col items-start">
                      {pendingBalance > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBreakdownTarget({ tenant, summary });
                          }}
                          className="text-left group"
                          title="Click to see month-by-month pending breakdown"
                        >
                          <span className="text-xs font-bold text-amber-600 dark:text-amber-400 underline decoration-dotted underline-offset-2 group-hover:text-amber-500">
                            ₹{pendingBalance.toLocaleString()} Pending ▾
                          </span>
                          <span className="block text-[10px] text-muted-foreground font-mono">
                            {previousPendingTotal > 0 && currentMonthBalance > 0
                              ? `₹${currentMonthBalance.toLocaleString()} cur + ₹${previousPendingTotal.toLocaleString()} prev`
                              : previousPendingTotal > 0
                              ? `From ${summary.previousDueItems.map((i) => i.monthLabel.split(' ')[0]).join(', ')}`
                              : paidAmount > 0
                              ? `Paid ₹${paidAmount.toLocaleString()} / ₹${expectedRent.toLocaleString()}`
                              : `Rent ₹${expectedRent.toLocaleString()}`}
                          </span>
                        </button>
                      ) : effectiveRentStatus === 'NotInMonth' ? (
                        <span className="text-[11px] font-medium text-muted-foreground">
                          Not in PG
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            {expectedRent === 0 && Number(tenant.rentAmount || 0) === 0 ? 'Paid (Shared)' : 'Paid'}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-mono">
                            (₹{expectedRent.toLocaleString()})
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button 
                      onClick={(e) => handleInvite(tenant, e)}
                      title="Send WhatsApp Invitation"
                      className="p-1.5 text-foreground hover:bg-accent rounded transition-colors"
                    >
                      <MessageCircle className="size-3.5" />
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); setEditingTenant(tenant); }}
                      title="Edit Tenant"
                      className="p-1.5 text-foreground hover:bg-accent rounded transition-colors"
                    >
                      <Edit2 className="size-3.5" />
                    </button>
                    <button 
                      onClick={(e) => handleDeleteClick(tenant, e)}
                      title="Delete Tenant"
                      className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              </div>
              );
            })
          )}
        </div>

        {/* Desktop / Tablet View: Tight Compact Table */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-secondary/40 text-muted-foreground font-medium border-b border-border text-xs">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">Tenant</th>
                <th className="px-3.5 py-2.5 font-medium">Room</th>
                <th className="px-3.5 py-2.5 font-medium">Rent Status</th>
                <th className="px-3.5 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredTenants.map((tenant) => {
                const summary = getTenantMonthSummary(tenant);
                const { paidAmount, expectedRent, pendingBalance, previousPendingTotal, currentMonthBalance, effectiveRentStatus, monthRoomNumber } = summary;
                return (
                <tr 
                  key={tenant.id} 
                  onClick={() => setViewingTenant(tenant)}
                  className="hover:bg-muted/40 transition-colors group cursor-pointer"
                >
                  <td className="px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      {tenant.photo ? (
                        <img src={tenant.photo} alt={tenant.name} className="size-7 rounded-md object-cover border border-border shrink-0" />
                      ) : (
                        <div className="size-7 rounded-md bg-secondary text-secondary-foreground flex items-center justify-center font-bold text-xs shrink-0">
                          {tenant.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="flex flex-col min-w-0">
                        <span className="font-medium text-foreground text-xs sm:text-sm">
                          {tenant.name}
                          {tenant.status === 'Left' && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground font-medium">Left</span>
                          )}
                        </span>
                        <span className="text-[10px] text-muted-foreground font-mono">{tenant.phone || 'No phone'}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-xs text-muted-foreground">
                    #{monthRoomNumber || 'N/A'}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="flex items-center gap-3">
                      <button 
                        onClick={(e) => handleToggleRentStatus(tenant, e)}
                        title={effectiveRentStatus === 'Paid' ? 'Mark as Pending' : 'Mark as Paid'}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          effectiveRentStatus === 'Paid' ? 'bg-foreground' : 'bg-muted-foreground/40'
                        }`}
                      >
                        <span className="sr-only">Toggle rent status</span>
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block size-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                            effectiveRentStatus === 'Paid' ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                      <div className="flex flex-col items-start">
                        {pendingBalance > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setBreakdownTarget({ tenant, summary });
                            }}
                            className="text-left group"
                            title="Click to see month-by-month pending breakdown"
                          >
                            <span className="text-xs font-bold text-amber-600 dark:text-amber-400 underline decoration-dotted underline-offset-2 group-hover:text-amber-500">
                              ₹{pendingBalance.toLocaleString()} Pending ▾
                            </span>
                            <span className="block text-[10px] text-muted-foreground font-mono">
                              {previousPendingTotal > 0 && currentMonthBalance > 0
                                ? `₹${currentMonthBalance.toLocaleString()} this mo + ₹${previousPendingTotal.toLocaleString()} prev due`
                                : previousPendingTotal > 0
                                ? `Previous balance (${summary.previousDueItems.map((i) => i.monthLabel).join(', ')})`
                                : paidAmount > 0
                                ? `Paid ₹${paidAmount.toLocaleString()} / ₹${expectedRent.toLocaleString()}`
                                : `Full rent ₹${expectedRent.toLocaleString()}`}
                            </span>
                          </button>
                        ) : effectiveRentStatus === 'NotInMonth' ? (
                          <span className="text-xs font-medium text-muted-foreground">
                            Not in PG ({formatMonthLabel(activeMonth)})
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              {expectedRent === 0 && Number(tenant.rentAmount || 0) === 0 ? 'Paid (Shared)' : 'Paid'}
                            </span>
                            <span className="text-[11px] text-muted-foreground font-mono">
                              ₹{expectedRent.toLocaleString()}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button 
                        onClick={(e) => handleInvite(tenant, e)}
                        title="Send WhatsApp Invitation"
                        className="p-1.5 text-foreground hover:bg-accent rounded-md transition-colors"
                      >
                        <MessageCircle className="size-3.5" />
                      </button>
                      <button 
                        onClick={(e) => { e.stopPropagation(); setEditingTenant(tenant); }}
                        title="Edit Tenant"
                        className="p-1.5 text-foreground hover:bg-accent rounded-md transition-colors"
                      >
                        <Edit2 className="size-3.5" />
                      </button>
                      <button 
                        onClick={(e) => handleDeleteClick(tenant, e)}
                        title="Delete Tenant"
                        className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors"
                        type="button"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
              {filteredTenants.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-xs text-muted-foreground">
                    {loading ? 'Loading...' : 'No tenants found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Password Protected Delete Confirmation Modal */}
      <PasswordDeleteModal
        open={deleteConfirm.show}
        onOpenChange={(open) => setDeleteConfirm(prev => ({ ...prev, show: open }))}
        title={`Delete Tenant: ${deleteConfirm.tenant?.name || ''}`}
        description="Permanently delete this tenant, their receipts, complaints, and invitations. Enter admin security code to confirm."
        itemDetails={
          deleteConfirm.tenant ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-foreground">{deleteConfirm.tenant.name}</span>
                <span className="font-mono text-muted-foreground">Room #{deleteConfirm.tenant.roomNumber || 'N/A'}</span>
              </div>
              <p className="text-[11px] text-destructive">
                Room #{deleteConfirm.tenant.roomNumber} occupancy will automatically decrease by 1.
              </p>
            </div>
          ) : undefined
        }
        onConfirm={confirmDelete}
      />

      {/* Modals */}
      <AddTenantModal 
        isOpen={isAddModalOpen} 
        onClose={() => setIsAddModalOpen(false)} 
      />

      <EditTenantModal 
        isOpen={!!editingTenant} 
        onClose={() => setEditingTenant(null)} 
        tenant={editingTenant}
        onUpdate={() => setEditingTenant(null)}
      />

      <TenantDetailsModal 
        isOpen={!!viewingTenant}
        onClose={() => setViewingTenant(null)}
        tenant={viewingTenant}
      />

      <PendingBreakdownModal
        isOpen={!!breakdownTarget}
        onClose={() => setBreakdownTarget(null)}
        tenant={breakdownTarget?.tenant || null}
        selectedMonth={activeMonth}
        summary={breakdownTarget?.summary || null}
        onOpenProfile={(t) => setViewingTenant(t)}
      />
    </div>
  );
};

export default Tenants;
