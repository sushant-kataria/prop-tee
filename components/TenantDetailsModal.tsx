import { SecurityDeposit } from './SecurityDeposit';
import { OwnerRentDates, RentDates } from './RentDates';
import { createPortal } from 'react-dom';
import { Amount } from './OwnerWorkspace';
import { computeTenantBalanceSummary } from '../lib/balances';
import { Choices } from '../components/OwnerInsights';
import React, { useEffect, useState } from 'react';
import {
  X,
  Calendar,
  DollarSign,
  Phone,
  Mail,
  Home,
  User,
  MapPin,
  Building2,
  FileText,
  Copy,
  Check,
  Printer,
  MessageCircle,
  Loader2,
  Plus,
  ArrowRightLeft,
  ZoomIn,
  DoorOpen,
  Repeat2,
  LogIn,
  Pencil,
  Trash2,
} from 'lucide-react';
import { Tenant, Payment, PaymentClaim, RoomHistoryEntry } from '../types';
import { useAuth } from '../context/AuthContext';
import { apiRequest, invalidateTables } from '../lib/api';
import { buildApplicationFormLink, ensureTenantApplicationLink, type CloudTenant } from '../lib/cloudTenants';
import { isPdfDataUrl } from '../lib/files';
import { Button } from '@/components/ui/button';
import RecordPaymentModal from './RecordPaymentModal';
import MoveRoomModal from './MoveRoomModal';
import DocumentPreviewModal from './DocumentPreviewModal';
import PaymentClaimsPanel from './PaymentClaimsPanel';
import EditPaymentSheet from './EditPaymentSheet';
import { toast } from '../lib/toast';

interface TenantDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenant: Tenant | null;
  ledger?: { month: string; payments: Payment[]; moves: RoomHistoryEntry[] };
  onEdit?: (tenant: Tenant) => void;
  onInvite?: (tenant: Tenant) => void;
}

type TimelineItem = {
  key: string;
  kind: 'joined' | 'moved' | 'swapped' | 'left';
  title: string;
  rooms: string;
  date: string;
  note?: string | null;
};

const shortDate = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Joining, every room move or swap, and moving out, newest first. */
function buildRoomTimeline(profile: Tenant, events: RoomHistoryEntry[], firstRoom: string | null): TimelineItem[] {
  const items: TimelineItem[] = [];
  const firstMove = events.find((e) => e.event_type === 'Transferred');
  const startRoom = firstRoom || firstMove?.from_room || profile.roomNumber || '';
  items.push({
    key: 'joined',
    kind: 'joined',
    title: 'Joined',
    rooms: startRoom ? `Room ${startRoom}` : 'No room yet',
    date: shortDate(profile.joinDate || profile.moveInDate || null),
  });
  events.forEach((e, i) => {
    const isLast = i === events.length - 1;
    if (e.event_type === 'Moved Out') {
      items.push({
        key: `ev-${e.id ?? i}`,
        kind: 'left',
        title: 'Moved out',
        rooms: `Room ${e.from_room || e.room_number || '?'}`,
        date: shortDate(isLast && profile.left_date ? profile.left_date : e.created_at),
        note: e.notes,
      });
    } else {
      const swapped = (e.notes || '').startsWith('Swapped rooms with');
      items.push({
        key: `ev-${e.id ?? i}`,
        kind: swapped ? 'swapped' : 'moved',
        title: swapped ? 'Swapped rooms' : 'Moved room',
        rooms: `Room ${e.from_room || '?'} → Room ${e.to_room || e.room_number || '?'}`,
        date: shortDate(e.created_at),
        note: e.notes,
      });
    }
  });
  return items.reverse();
}

const TIMELINE_ICON: Record<TimelineItem['kind'], React.ElementType> = {
  joined: LogIn,
  moved: ArrowRightLeft,
  swapped: Repeat2,
  left: DoorOpen,
};

const TenantDetailsModal: React.FC<TenantDetailsModalProps> = ({ isOpen, onClose, tenant, onEdit, onInvite, ledger }) => {
  const [editingMobile, setEditingMobile] = useState(false);
  const [savingMobile, setSavingMobile] = useState(false);
  const { isDemo, role } = useAuth();
  const [profile, setProfile] = useState<Tenant | null>(tenant);
  const [history, setHistory] = useState<Payment[]>([]);
  const [claims, setClaims] = useState<PaymentClaim[]>([]);
  const [roomEvents, setRoomEvents] = useState<RoomHistoryEntry[]>([]);
  const [firstRoom, setFirstRoom] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pvrLoading, setPvrLoading] = useState(false);
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [editingPay, setEditingPay] = useState<{ payment: Payment; remove: boolean } | null>(null);
  const [isMoveRoomOpen, setIsMoveRoomOpen] = useState(false);
  const [editingFollowup, setEditingFollowup] = useState(false);
  const [followupDate, setFollowupDate] = useState('');
  const [followupLabel, setFollowupLabel] = useState('');
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title: string; filename?: string } | null>(null);
  const requestId = React.useRef(0);
  const [section, setSection] = useState('Overview');
  useEffect(() => setSection('Overview'), [tenant?.id, isOpen]);
  useEffect(() => {
    setEditingMobile(false);
    setProfile(tenant);
    setHistory([]);
    setLoading(false);
    setFollowupDate(tenant?.followup_date || '');
    setFollowupLabel(tenant?.followup_label || '');
    setNoteText(tenant?.notes || '');
    setEditingFollowup(false);
    setPreviewDoc(null);
    setClaims([]);
    setRoomEvents([]);
    setFirstRoom(null);
    if (isOpen && tenant?.id && !isDemo) {
      fetchDetails(tenant.id);
    }
    return () => { requestId.current++; };
  }, [isOpen, tenant, isDemo]);

  const fetchDetails = async (tenantId: string | number) => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const res = await apiRequest<{
        tenant?: Tenant | null;
        payments: Payment[];
        claims?: PaymentClaim[];
        roomEvents?: RoomHistoryEntry[];
        firstRoom?: string | null;
      }>(`/admin/tenants/${tenantId}`);
      if (id !== requestId.current) return;
      setClaims(res?.claims || []);
      setRoomEvents(res?.roomEvents || []);
      setFirstRoom(res?.firstRoom || null);
      if (res?.tenant) {
        setProfile(res.tenant);
        setFollowupDate(res.tenant.followup_date || '');
        setFollowupLabel(res.tenant.followup_label || '');
        setNoteText(res.tenant.notes || '');
      }
      setHistory(res?.payments || []);
    } catch (err) {
      if (id !== requestId.current) return;
      console.error('Failed to fetch tenant profile & payment history:', err);
      setHistory([]);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [isOpen]);
  if (!isOpen || !profile || profile.id !== tenant?.id) return null;
  const balance = ledger && computeTenantBalanceSummary(profile, ledger.month, ledger.payments, ledger.moves);
  const records = isDemo && ledger ? ledger.payments.filter(p => String(p.tenantId) === String(profile.id)) : history;

  const getFormLink = async () => {
    if (profile.application_token) {
      return buildApplicationFormLink(profile.application_token);
    }
    if (profile.id) {
      const link = await ensureTenantApplicationLink(profile.id);
      return link;
    }
    return buildApplicationFormLink();
  };

  const handleCopyFormLink = async () => {
    try {
      const link = await getFormLink();
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleWhatsAppFormLink = async () => {
    try {
      const link = await getFormLink();
      const cleanPhone = (profile.phone || '').replace(/\D/g, '').slice(-10);
      const msg =
        `Hi ${profile.name}${profile.roomNumber ? ` (Room ${profile.roomNumber})` : ''}!\n\n` +
        `Please fill your Ashirwad PG Verification & Profile Form here:\n${link}`;
      const waUrl =
        cleanPhone.length === 10
          ? `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`
          : `https://wa.me/?text=${encodeURIComponent(msg)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenPvr = async () => {
    setPvrLoading(true);
    try {
      const { buildFilledPvrPdf, openPdfBytes } = await import('../lib/pvr');
      const bytes = await buildFilledPvrPdf(profile as unknown as CloudTenant);
      const safe = (profile.name || 'tenant').replace(/[^\w]+/g, '_');
      openPdfBytes(bytes, `PVR_${safe}.pdf`);
    } catch (err) {
      console.error('PVR build error:', err);
    } finally {
      setPvrLoading(false);
    }
  };

  const handleSaveFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.id) return;
    setSavingNote(true);
    try {
      const derivedLabel =
        followupLabel.trim() ||
        (followupDate
          ? new Date(`${followupDate}T00:00:00`).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            })
          : '');
      const res = await apiRequest<{ tenant: Tenant }>(`/admin/tenants/${profile.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          followup_date: followupDate || null,
          followup_label: derivedLabel || null,
          notes: noteText.trim() || null,
        }),
      });
      if (res?.tenant) {
        setProfile(res.tenant);
      }
      invalidateTables('tenants', 'room_history');
      setEditingFollowup(false);
    } catch (err: any) {
      toast(err?.message || 'Failed to save note.');
    } finally {
      setSavingNote(false);
    }
  };

  const openDocument = (dataUrl: string, title = 'Document Preview') => {
    const safeName = (profile?.name || 'tenant').replace(/[^\w]+/g, '_');
    const docSlug = title.toLowerCase().replace(/[^\w]+/g, '_');
    const ext = isPdfDataUrl(dataUrl) ? 'pdf' : 'jpg';
    setPreviewDoc({
      url: dataUrl,
      title,
      filename: `${safeName}_${docSlug}.${ext}`,
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[49] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-in fade-in duration-200" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Resident profile" className="resident-sheet h-[89dvh] bg-background w-full sm:max-w-2xl rounded-t-[28px] sm:rounded-2xl shadow-2xl border-t sm:border border-border flex flex-col max-h-[92dvh] sm:max-h-[90dvh] overflow-hidden animate-in slide-in-from-bottom-10 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-300 ease-out">
        <div className="pt-2.5 pb-0.5 flex justify-center sm:hidden shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-border" />
        </div>
        {/* Header */}
        <div className="flex justify-between items-center px-5 pt-2 pb-4 sm:p-6 border-b border-border/70 gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            {profile.photo ? (
              <button
                type="button"
                onClick={() => openDocument(profile.photo!, `${profile.name} - Profile Photo`)}
                className="relative group shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-primary"
                title="Tap to view full photo"
                aria-label="View profile photo"
              >
                <img
                  src={profile.photo}
                  alt={profile.name}
                  className="w-14 h-14 rounded-full object-cover border-2 border-primary/30"
                />
                <span className="absolute -bottom-0.5 -right-0.5 size-5 rounded-full bg-background border border-border shadow flex items-center justify-center text-foreground">
                  <ZoomIn className="size-2.5" />
                </span>
              </button>
            ) : (
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center text-primary-foreground text-xl font-semibold shrink-0">
                {profile.name.charAt(0)}
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-[26px] leading-tight tracking-tight font-bold text-foreground truncate">{profile.name}</h3>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span
                  className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                    profile.status === 'Active' ? 'bg-foreground text-background' : 'bg-secondary text-foreground'
                  }`}
                >
                  {profile.status}
                </span>
                {profile.application_submitted_at && (
                  <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    KYC submitted
                  </span>
                )}
              </div>
            </div>
          </div>

          <button onClick={onClose} className="size-9 rounded-full bg-secondary text-foreground hover:bg-secondary/80 flex items-center justify-center shrink-0 transition-colors" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>

        <div className="px-4 py-2 shrink-0">
          <Choices label="Resident details" value={section} onChange={setSection}
            options={['Overview','Payments','Personal','Documents']} />
        </div>
        <div key={section} className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-border pb-[env(safe-area-inset-bottom)]">
          {section === 'Overview' && <>
            {balance && ledger && <button type="button" className="figure sand mx-4 mt-2 w-[calc(100%-2rem)]" onClick={() => setSection('Payments')}>
              <span className="kicker">Outstanding balance</span>
              <strong><Amount value={balance.totalPending}/></strong>
              <small>Through {new Date(ledger.month + '-01T12:00:00').toLocaleDateString('en-IN',{month:'short',year:'numeric'})} · View ledger ›</small>
            </button>}
            <div className="mx-4 mt-3">{ledger
              ? <RentDates tenant={profile} payments={ledger.payments} roomHistory={ledger.moves}/>
              : <OwnerRentDates tenant={profile}/>}</div>
            <div className="mx-4 mt-3">
              <SecurityDeposit key={profile.id} tenant={profile} onUpdated={!isDemo && role === 'owner'
                ? updated => setProfile(current => current?.id === updated.id ? updated : current) : undefined}/>
            </div>
            <h4 className="list-heading px-5">Resident details</h4>
            <div className="paper mx-4 space-y-3">
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <Home className="w-4 h-4 shrink-0" /> Room {profile.roomNumber || 'Unassigned'}
              </div>
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <Calendar className="w-4 h-4 shrink-0" /> Joined {profile.joinDate || 'N/A'}
                {profile.status === 'Left' && profile.left_date ? ` • Left ${profile.left_date}` : ''}
              </div>
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <DollarSign className="w-4 h-4 shrink-0" /> Rent: ₹{Number(profile.rentAmount || 0).toLocaleString()}
                {profile.rent_override != null
                  ? ' (custom)'
                  : `${profile.occupancy === 'whole_room' ? ' · whole room' : ''}${profile.uses_geyser ? ' · with geyser' : ''}`}
              </div>
            </div>
          <p className="sage mx-4 mt-3 rounded-2xl p-4 text-sm">Contact information and documents stay hidden until you open Personal or Documents.</p>
          <details className="paper mx-4 mt-3">
            <summary className="cursor-pointer font-semibold">Resident actions</summary>
            <div className="flex flex-wrap gap-2 pt-3">
            {profile.status !== 'Left' && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                onClick={() => setIsMoveRoomOpen(true)}
              >
                <ArrowRightLeft className="size-3.5" /> Move / swap / move out
              </Button>
            )}
            {onEdit && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                onClick={() => onEdit(profile)}
              >
                Edit Profile
              </Button>
            )}
            {onInvite && profile.status !== 'Left' && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                onClick={() => onInvite(profile)}
              >
                <MessageCircle className="size-3.5" /> Invite to app
              </Button>
            )}
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={handleCopyFormLink}>
              {copiedLink ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
              {copiedLink ? 'Copied Link!' : 'Copy Form Link'}
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5 text-emerald-600" onClick={handleWhatsAppFormLink}>
              <MessageCircle className="size-3.5" /> WA Form
            </Button>
            <Button size="sm" variant="secondary" className="h-8 text-xs gap-1.5 ml-auto" disabled={pvrLoading} onClick={handleOpenPvr}>
              {pvrLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Printer className="size-3.5" />}
              PVR PDF
            </Button>
          </div>
          </details>
            <div className="p-5 space-y-5">
            <div className="p-3.5 rounded-xl bg-secondary/35 border border-border space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Call Follow-Up & Notes
                  </span>
                  {profile.followup_label && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                      Call / Pay by: {profile.followup_label}
                    </span>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs px-2"
                  onClick={() => setEditingFollowup((v) => !v)}
                >
                  {editingFollowup ? 'Cancel' : profile.notes || profile.followup_label ? 'Edit Note' : '+ Add Follow-up'}
                </Button>
              </div>

              {editingFollowup ? (
                <form onSubmit={handleSaveFollowup} className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground block mb-1">
                        Follow-up / Call Date
                      </label>
                      <input
                        type="date"
                        value={followupDate}
                        onChange={(e) => setFollowupDate(e.target.value)}
                        className="w-full h-8 px-2.5 text-xs bg-background border border-border rounded-md"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground block mb-1">
                        Date / Window Label (e.g. 7–10th Dec)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 10th Dec or Before 15th Dec"
                        value={followupLabel}
                        onChange={(e) => setFollowupLabel(e.target.value)}
                        className="w-full h-8 px-2.5 text-xs bg-background border border-border rounded-md"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">
                      Notes (Call summary, reason, promised amount)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="e.g. At home as mother is ill; will pay Nov rent by 10th Dec..."
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      className="w-full p-2 text-xs bg-background border border-border rounded-md resize-y"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => {
                        setFollowupDate('');
                        setFollowupLabel('');
                        setNoteText('');
                      }}
                    >
                      Clear
                    </Button>
                    <Button type="submit" size="sm" className="h-7 text-xs" disabled={savingNote}>
                      {savingNote ? 'Saving...' : 'Save Follow-Up'}
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {profile.notes || 'No follow-up notes saved yet.'}
                </p>
              )}
            </div>

            {!isDemo && !loading && (
              <div>
                <h4 className="font-semibold mb-3 text-sm text-muted-foreground">Room Timeline</h4>
                <ol className="relative space-y-3 pl-1">
                  {buildRoomTimeline(profile, roomEvents, firstRoom).map((item, idx, all) => {
                    const Icon = TIMELINE_ICON[item.kind];
                    return (
                      <li key={item.key} className="relative flex gap-3">
                        {idx < all.length - 1 && (
                          <span className="absolute left-[15px] top-8 bottom-[-12px] w-px bg-border" aria-hidden="true" />
                        )}
                        <span
                          className={`relative z-10 size-8 rounded-full flex items-center justify-center shrink-0 ${
                            item.kind === 'left'
                              ? 'bg-destructive/10 text-destructive'
                              : item.kind === 'joined'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-primary/10 text-primary'
                          }`}
                        >
                          <Icon className="size-4" />
                        </span>
                        <div className="flex-1 min-w-0 p-3 rounded-lg bg-secondary/30 border border-border">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <p className="font-medium text-sm text-foreground">{item.title}</p>
                            {item.date && <span className="text-xs text-muted-foreground">{item.date}</span>}
                          </div>
                          <p className="text-xs font-mono text-foreground mt-0.5">{item.rooms}</p>
                          {item.note && <p className="text-xs text-muted-foreground italic mt-0.5">{item.note}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
            </div>
          </>}
          {section === 'Personal' && <div className="p-5 space-y-4">
            <div className="space-y-3">
              {profile.father_name && (
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <User className="w-4 h-4 shrink-0" /> Father: {profile.father_name}
                </div>
              )}
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <User className="w-4 h-4 shrink-0" />
                <span>
                  Parent / Guardian: {profile.emergency_name || 'Not added'}
                  {profile.emergency_phone ? (
                    <>
                      {' • '}
                      <a href={`tel:${profile.emergency_phone}`} className="text-primary underline underline-offset-2">
                        {profile.emergency_phone}
                      </a>
                    </>
                  ) : null}
                </span>
              </div>
            </div>
            <div className="space-y-2.5">
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <Phone className="w-4 h-4 shrink-0" /> {profile.phone || 'No mobile'}
                {role === 'owner' && !isDemo && !editingMobile && (
                  <Button size="sm" variant="outline" className="ml-auto" onClick={() => setEditingMobile(true)}>Edit phone</Button>
                )}
              </div>
              {editingMobile && role === 'owner' && !isDemo && (
                <form className="space-y-2" onSubmit={async e => {
                  e.preventDefault();
                  const phone = String(new FormData(e.currentTarget).get('mobile') || '');
                  setSavingMobile(true);
                  try {
                    const res = await apiRequest<{tenant: Tenant}>(`/admin/tenants/${profile.id}`, {
                      method: 'PATCH', body: JSON.stringify({ phone }),
                    });
                    setProfile(current => current?.id === profile.id ? res.tenant : current);
                    setEditingMobile(false);
                    invalidateTables('tenants', 'applications');
                    toast('Mobile updated for KYC matching.');
                  } catch (err: any) { toast(err.message || 'Could not update mobile.'); }
                  finally { setSavingMobile(false); }
                }}>
                  <input className="w-full rounded-xl border bg-background px-3 py-2 text-base" aria-label="Mobile number" type="tel" name="mobile" required defaultValue={profile.phone || ''} />
                  <p className="text-xs text-muted-foreground">Future KYC submissions will use the new number.</p>
                  <div className="flex gap-2">
                    <Button type="submit" disabled={savingMobile}>{savingMobile ? 'Saving…' : 'Save phone'}</Button>
                    <Button type="button" variant="outline" disabled={savingMobile} onClick={() => setEditingMobile(false)}>Cancel</Button>
                  </div>
                </form>
              )}
              <div className="flex items-center gap-3 text-sm text-muted-foreground break-all">
                <Mail className="w-4 h-4 shrink-0" /> {profile.email || 'No email'}
              </div>
              {(profile.home_address || profile.address) && (
                <div className="flex items-start gap-3 text-sm text-muted-foreground">
                  <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{profile.home_address || profile.address}</span>
                </div>
              )}
              {profile.office_name && (
                <div className="flex items-start gap-3 text-sm text-muted-foreground">
                  <Building2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {profile.office_name}
                    {profile.office_address ? ` — ${profile.office_address}` : ''}
                  </span>
                </div>
              )}
            </div>
          </div>
}
          {section === 'Documents' && <>
            {!profile.id_file_1 && !profile.id_file_2 && <p className="p-5 text-sm">No documents uploaded.</p>}
          {/* KYC Documents */}
          {(profile.id_file_1 || profile.id_file_2) && (
            <div className="p-5 sm:p-6 space-y-3">
              <h4 className="font-semibold text-xs text-muted-foreground flex items-center gap-1.5">
                <FileText className="size-3.5" /> Uploaded KYC Documents
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {profile.id_file_1 && (
                  <div className="p-3 rounded-lg border border-border bg-secondary/20 space-y-2">
                    <p className="text-xs font-semibold text-foreground truncate">
                      ID 1: {profile.id_type_1 || 'POI Document'}
                    </p>
                    {isPdfDataUrl(profile.id_file_1) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs w-full"
                        onClick={() => openDocument(profile.id_file_1!, `ID 1 - ${profile.id_type_1 || 'POI Document'}`)}
                      >
                        Open PDF Document
                      </Button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openDocument(profile.id_file_1!, `ID 1 - ${profile.id_type_1 || 'POI Document'}`)}
                        className="relative block w-full rounded overflow-hidden border border-border group focus:outline-none focus:ring-2 focus:ring-primary"
                        title="Tap to view full ID"
                      >
                        <img
                          src={profile.id_file_1}
                          alt="ID 1"
                          className="h-28 w-full object-cover group-hover:opacity-90"
                        />
                        <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/70 text-white text-xs font-medium inline-flex items-center gap-1">
                          <ZoomIn className="size-3" /> View
                        </span>
                      </button>
                    )}
                  </div>
                )}
                {profile.id_file_2 && (
                  <div className="p-3 rounded-lg border border-border bg-secondary/20 space-y-2">
                    <p className="text-xs font-semibold text-foreground truncate">
                      ID 2: {profile.id_type_2 || 'POR Document'}
                    </p>
                    {isPdfDataUrl(profile.id_file_2) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs w-full"
                        onClick={() => openDocument(profile.id_file_2!, `ID 2 - ${profile.id_type_2 || 'POR Document'}`)}
                      >
                        Open PDF Document
                      </Button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openDocument(profile.id_file_2!, `ID 2 - ${profile.id_type_2 || 'POR Document'}`)}
                        className="relative block w-full rounded overflow-hidden border border-border group focus:outline-none focus:ring-2 focus:ring-primary"
                        title="Tap to view full ID"
                      >
                        <img
                          src={profile.id_file_2}
                          alt="ID 2"
                          className="h-28 w-full object-cover group-hover:opacity-90"
                        />
                        <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/70 text-white text-xs font-medium inline-flex items-center gap-1">
                          <ZoomIn className="size-3" /> View
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          </>}
          {section === 'Payments' && <div className="p-5 space-y-5">
            <PaymentClaimsPanel
              claims={claims}
              title="Payments reported by tenant"
              onChanged={() => profile.id && fetchDetails(profile.id)}
            />

            <div>
              <h4 className="font-semibold mb-4 text-sm text-muted-foreground">
                Payment History ({records.length})
              </h4>
            {loading ? (
              <div className="text-center py-4 text-sm text-muted-foreground">Loading history...</div>
            ) : records.length === 0 ? (
              <div className="text-center py-4 text-muted-foreground text-sm">No payment history found.</div>
            ) : (
              <div className="space-y-2">
                {records.map((pay) => {
                  const bm =
                    pay.billing_month && /^\d{4}-\d{2}$/.test(pay.billing_month)
                      ? new Date(
                          Number(pay.billing_month.split('-')[0]),
                          Number(pay.billing_month.split('-')[1]) - 1,
                          1
                        ).toLocaleString('en-US', { month: 'short', year: 'numeric' })
                      : null;
                  return (
                    <div
                      key={pay.id}
                      className="flex justify-between items-center p-3 rounded-lg bg-secondary/30 border border-border gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-medium text-sm text-foreground">{pay.type}</p>
                          {bm && (
                            <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-xs font-semibold">
                              {bm}
                            </span>
                          )}
                          {pay.room_number && (
                            <span className="px-1.5 py-0.5 rounded bg-secondary text-foreground text-xs font-semibold">
                              Room {pay.room_number}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {pay.date} • {pay.method}
                        </p>
                        {pay.notes && (
                          <p className="text-xs text-muted-foreground italic mt-0.5">{pay.notes}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-sm font-semibold mr-1">
                          + ₹{Number(pay.amount || 0).toLocaleString('en-IN')}
                        </span>
                        {!isDemo && pay.id && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditingPay({ payment: pay, remove: false })}
                              title="Edit payment"
                              aria-label="Edit payment"
                              className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                            >
                              <Pencil className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPay({ payment: pay, remove: true })}
                              title="Remove payment"
                              aria-label="Remove payment"
                              className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </div>
}
        </div>
        <div className="p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <Button className="w-full rounded-full h-11" onClick={() => setIsRecordPaymentOpen(true)}>Record payment</Button>
        </div>
      </div>

      <EditPaymentSheet
        payment={editingPay?.payment || null}
        startWithRemove={!!editingPay?.remove}
        onClose={() => setEditingPay(null)}
        onChanged={() => {
          if (profile?.id) fetchDetails(profile.id);
        }}
      />

      <RecordPaymentModal
        isOpen={isRecordPaymentOpen}
        onClose={() => setIsRecordPaymentOpen(false)}
        preselectedTenant={profile}
        onSaved={() => {
          if (profile?.id) fetchDetails(profile.id);
        }}
      />

      <MoveRoomModal
        isOpen={isMoveRoomOpen}
        onClose={() => setIsMoveRoomOpen(false)}
        tenant={profile}
        onMoved={(updated) => {
          if (updated) setProfile(updated);
          const id = updated?.id ?? profile?.id;
          if (id) fetchDetails(id);
        }}
      />

      <DocumentPreviewModal
        url={previewDoc?.url || null}
        title={previewDoc?.title}
        filename={previewDoc?.filename}
        onClose={() => setPreviewDoc(null)}
      />
    </div>, document.body
  );
};

export default TenantDetailsModal;
