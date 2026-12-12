import { Choices } from '../components/OwnerInsights';
import React, { useState } from 'react';
import { CheckCircle, Clock, Trash2, MessageSquare, MessageCircle, Check } from 'lucide-react';
import { Tenant } from '../types';
import { useAuth } from '../context/AuthContext';
import { useComplaints } from '../hooks/useComplaints';
import { useSupabase } from '../hooks/useSupabase';
import { trackEvent } from '../lib/analytics';
import { apiRequest, invalidateTables } from '../lib/api';
import PasswordDeleteModal from '../components/PasswordDeleteModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toast } from '../lib/toast';
import { ListRowsSkeleton } from '@/components/ui/skeleton';

const Complaints: React.FC = () => {
  const { data: complaints, loading, setData: setComplaints } = useComplaints();
  const { data: tenants } = useSupabase<Tenant>('tenants');
  const { isDemo } = useAuth();
  const [queue, setQueue] = useState('Open');
  const visible = complaints.filter(c => {
    if (queue === 'Resolved') return c.status === 'Resolved';
    if (queue === 'Urgent') return c.priority === 'High' && c.status !== 'Resolved';
    if (queue === 'In progress') return c.status === 'In Progress';
    return c.status !== 'Resolved';
  });
  const [deleteConfirm, setDeleteConfirm] = useState<{show: boolean, id: number | null}>({show: false, id: null});
  const [resolvedToast, setResolvedToast] = useState<{tenantName: string, phone: string, title: string} | null>(null);

  const getTenant = (tenantId: string | number, tenantName?: string) => {
    return tenants.find(t => String(t.id) === String(tenantId) || (tenantName && t.name?.toLowerCase() === tenantName.toLowerCase()));
  };

  const updateStatus = async (id: string | number, status: 'Resolved' | 'In Progress') => {
    if (isDemo) {
      toast("Demo Mode: Cannot update complaint status.");
      return;
    }

    const complaint = complaints.find(c => c.id === id);
    const tenant = complaint ? getTenant(complaint.tenantId, complaint.tenantName) : null;
    const prevStatus = complaint?.status;

    setComplaints(prev => prev.map(c => c.id === id ? { ...c, status } : c));
    trackEvent('complaint_status_updated');

    if (status === 'Resolved' && tenant?.phone) {
      setResolvedToast({
        tenantName: tenant.name || complaint?.tenantName || 'Tenant',
        phone: tenant.phone.replace(/\D/g, '').slice(-10),
        title: complaint?.title || 'Maintenance Request',
      });
    }
    
    try {
      await apiRequest(`/admin/complaints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      invalidateTables('complaints');
    } catch (e) {
      console.error('Failed to update status:', e);
      if (prevStatus) {
        setComplaints(prev => prev.map(c => c.id === id ? { ...c, status: prevStatus } : c));
      }
    }
  };

  const handleDeleteComplaint = (id: string | number) => {
    if (isDemo) {
      toast("Action Restricted: You are in Demo Mode. Cannot delete real data.");
      return;
    }

    if (!id) {
      toast("Error: Complaint ID missing.");
      return;
    }

    setDeleteConfirm({show: true, id: Number(id)});
  };

  const confirmDelete = async () => {
    const id = deleteConfirm.id;
    setDeleteConfirm({show: false, id: null});
    
    if (!id) return;
    
    const prev = [...complaints];
    setComplaints(prevComplaints => prevComplaints.filter(c => c.id !== id));

    try {
      await apiRequest(`/admin/complaints/${id}`, {
        method: 'DELETE',
      });
      invalidateTables('complaints');
    } catch (e: any) {
      console.error('Delete failed:', e);
      toast(`Failed to delete complaint: ${e.message}`);
      setComplaints(prev);
    }
  };

  const openCount = complaints.filter(c => c.status !== 'Resolved').length;
  return (
    <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-28 md:pb-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground">Complaints</h1>

        </div>
      </div>
      <div className="figure sage">
        <span className="kicker">Resident support</span>
        <strong className="!text-3xl">{loading ? 'Loading…' : openCount ? openCount+' open' : 'No open items'}</strong>
        <small>{complaints.filter(c=>c.status==='In Progress').length} in progress · {complaints.length-openCount} resolved</small>
      </div>
      <Choices label="Complaint queue" options={['Open','Urgent','In progress','Resolved']} value={queue} onChange={setQueue}/>

      {/* Resolved WhatsApp Notification Toast */}
      {resolvedToast && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5">
            <Check className="size-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <p className="text-xs sm:text-sm font-semibold text-foreground">
                Marked as Resolved! Notify {resolvedToast.tenantName}?
              </p>
              <p className="text-xs text-muted-foreground">
                Send an instant WhatsApp message informing them their complaint is fixed.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <a
              href={`https://wa.me/91${resolvedToast.phone}?text=${encodeURIComponent(
                `Hello ${resolvedToast.tenantName},\n\nYour complaint regarding "${resolvedToast.title}" has been successfully RESOLVED by the Ashirwad PG management team.\n\nThank you for your patience!`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <MessageCircle className="size-3.5" />
              Notify on WhatsApp
            </a>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => setResolvedToast(null)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-[28px] bg-card border border-border/70 overflow-hidden">
          <ListRowsSkeleton rows={4} />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visible.length === 0 ? (
            <div className="col-span-full py-12 text-center text-muted-foreground bg-card border border-dashed rounded-xl p-8">
              <MessageSquare className="size-10 mx-auto mb-2 opacity-40" />
              <p className="font-semibold text-sm">{queue === 'Open' ? 'You’re all caught up.' : 'Nothing in this queue.'}</p>
              <p className="text-xs mt-1">Tenants can file complaints from their portal.</p>
            </div>
          ) : (
            visible.map((c) => {
              const tenant = getTenant(c.tenantId, c.tenantName);
              return (
                <div 
                  key={c.id} 
                  className="bg-card p-4 rounded-xl border border-border shadow-sm flex flex-col justify-between hover:border-primary/40 transition-all gap-3"
                >
                  <div>
                    <div className="flex justify-between items-start mb-2 gap-2">
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold tracking-wide ${
                        c.priority === 'High' ? 'bg-destructive/15 text-destructive font-semibold' : 
                        c.priority === 'Medium' ? 'bg-secondary text-foreground' : 
                        'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                      }`}>
                        {c.priority}
                      </span>
                      <Badge variant={c.status === 'Resolved' ? 'default' : c.status === 'In Progress' ? 'secondary' : 'outline'} className="text-xs">
                        {c.status}
                      </Badge>
                    </div>

                    <h3 className="font-semibold text-sm text-foreground">{c.title}</h3>
                    <p className="text-xs text-muted-foreground mt-1 mb-3 line-clamp-2">{c.description}</p>
                    
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-2 border-t border-border/50">
                      <span className="font-semibold text-foreground">
                        {tenant?.name || c.tenantName || 'Unknown Tenant'}
                      </span>
                      {tenant?.roomNumber && (
                        <>
                          <span>•</span>
                          <span className="font-mono font-medium text-foreground">Room #{tenant.roomNumber}</span>
                        </>
                      )}
                      {c.created_at && (
                        <>
                          <span>•</span>
                          <span>{new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                        </>
                      )}
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex items-center gap-1.5">
                      {tenant?.phone && (
                        <a
                          href={`https://wa.me/91${tenant.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                            `Hello ${tenant.name}, regarding your complaint "${c.title}"...`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-accent rounded-md transition-colors"
                          title="WhatsApp Tenant"
                        >
                          <MessageCircle className="size-3.5" />
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {c.status !== 'Resolved' && (
                        <button 
                          onClick={() => updateStatus(c.id!, 'Resolved')} 
                          className="px-2.5 py-1 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold rounded-md flex items-center gap-1 transition-colors" 
                          title="Mark Resolved"
                        >
                          <CheckCircle className="size-3.5" />
                          <span>Resolve</span>
                        </button>
                      )}
                      {c.status === 'Pending' && (
                        <button 
                          onClick={() => updateStatus(c.id!, 'In Progress')} 
                          className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950 rounded-md transition-colors" 
                          title="Mark In Progress"
                        >
                          <Clock className="size-3.5" />
                        </button>
                      )}
                      <button 
                        onClick={() => handleDeleteComplaint(c.id!)} 
                        className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors" 
                        title="Delete Complaint"
                        type="button"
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
      )}

      {/* Password Protected Delete Confirmation Modal */}
      <PasswordDeleteModal
        open={deleteConfirm.show}
        onOpenChange={(open) => setDeleteConfirm(prev => ({ ...prev, show: open }))}
        title="Delete Complaint"
        description="Are you sure you want to delete this complaint? Enter admin security code to confirm."
        itemDetails={
          deleteConfirm.id ? (
            <div className="flex items-center justify-between">
              <span>{complaints.find(c => c.id === deleteConfirm.id)?.title || 'Complaint'}</span>
              <span className="font-semibold text-destructive font-mono">
                #{deleteConfirm.id}
              </span>
            </div>
          ) : undefined
        }
        onConfirm={confirmDelete}
      />
    </div>
  );
};

export default Complaints;
