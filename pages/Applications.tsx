import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Loader2,
  Printer,
  Link2,
  Copy,
  Check,
  MessageCircle,
  Search,
  UserCheck,
  Image as ImageIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '../context/AuthContext';
import {
  approveCloudTenant,
  buildApplicationFormLink,
  ensureTenantApplicationLink,
  listAllApplications,
  rejectCloudTenant,
  type CloudTenant,
} from '../lib/cloudTenants';
import { isPdfDataUrl } from '../lib/files';
import TenantDetailsModal from '../components/TenantDetailsModal';
import DocumentPreviewModal from '../components/DocumentPreviewModal';
import { getDemoTableData } from '../lib/demoData';
import { Tenant } from '../types';
import { apiRequest } from '../lib/api';
import { resolveTenantFile } from '../lib/tenantFiles';
import { useTenantPhotos } from '../lib/tenantPhotos';
import { DEFAULT_RENT_RATES, RentChoice, RentRates, finalRent, loadRentRates, rentPayload } from '../lib/rent';
import RentFields from '../components/RentFields';
import { confirmDialog } from '../lib/toast';

type FilterTab = 'new' | 'active' | 'pending' | 'past' | 'denied';

const hasSubmittedFormDetails = (t: CloudTenant) =>
  Boolean(
    t.application_submitted_at ||
      t.photo ||
      t.has_photo ||
      t.id_file_1 ||
      t.id_file_2 ||
      t.has_id_file_1 ||
      t.has_id_file_2 ||
      t.father_name ||
      t.home_address
  );

/** New signups waiting for a room. Everyone else is a current tenant, a past tenant or a denied applicant. */
const isNewApplication = (t: CloudTenant) =>
  t.status !== 'Left' && (t.application_status === 'pending' || !t.application_status);

const tabOf = (t: CloudTenant): FilterTab => {
  if (t.application_status === 'rejected') return 'denied';
  if (t.status === 'Left') return 'past';
  if (isNewApplication(t)) return 'new';
  return hasSubmittedFormDetails(t) ? 'active' : 'pending';
};

const Applications: React.FC = () => {
  const { user, isDemo } = useAuth();
  const [rows, setRows] = useState<CloudTenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [allotFor, setAllotFor] = useState<CloudTenant | null>(null);
  const [roomNumber, setRoomNumber] = useState('');
  const [rentAmount, setRentAmount] = useState('6500');
  const [rates, setRates] = useState<RentRates>(DEFAULT_RENT_RATES);
  const [rentChoice, setRentChoice] = useState<RentChoice>({ occupancy: 'bed', usesGeyser: false, customRent: '' });
  const [roomTypes, setRoomTypes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!allotFor) return;
    loadRentRates().then(setRates);
    setRentChoice({ occupancy: 'bed', usesGeyser: false, customRent: '' });
    apiRequest<{ data: any[] }>('/admin/table?name=rooms')
      .then((res) =>
        setRoomTypes(Object.fromEntries((res?.data || []).map((r: any) => [String(r.number), String(r.type || '')])))
      )
      .catch(() => setRoomTypes({}));
  }, [allotFor]);

  const allotRoomType = roomTypes[roomNumber.trim()];
  const allotRent = finalRent(allotRoomType, rentChoice, rates) ?? (Number(rentAmount) || 0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pvrBusyId, setPvrBusyId] = useState<string | number | null>(null);

  const [tab, setTab] = useState<FilterTab>('active');
  const [tabChosen, setTabChosen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [viewingTenant, setViewingTenant] = useState<Tenant | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ url: string; title: string; filename?: string } | null>(null);

  // Lists come without photos; they arrive here once, after the list shows.
  const tenantPhotos = useTenantPhotos();
  const photoOf = (row: CloudTenant) => row.photo || tenantPhotos[String(row.id)] || null;

  const openQuickDoc = (url: string, tenantName: string, label: string) => {
    const safeName = (tenantName || 'tenant').replace(/[^\w]+/g, '_');
    const docSlug = label.toLowerCase().replace(/[^\w]+/g, '_');
    const ext = isPdfDataUrl(url) ? 'pdf' : 'jpg';
    setPreviewDoc({
      url,
      title: `${tenantName} - ${label}`,
      filename: `${safeName}_${docSlug}.${ext}`,
    });
  };

  const [docLoading, setDocLoading] = useState<string | null>(null);

  const openRowFile = async (row: CloudTenant, key: 'id_file_1' | 'id_file_2', label: string) => {
    const tag = `${row.id}-${key.slice(-1)}`;
    setDocLoading(tag);
    try {
      const url = await resolveTenantFile(row, key);
      if (url) openQuickDoc(url, row.name || 'Tenant', label);
      else setError('That document could not be found.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that document.');
    } finally {
      setDocLoading(null);
    }
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemo) {
        setRows(getDemoTableData('applications'));
        return;
      }
      const list = await listAllApplications();
      const rank = (s?: string | null, submitted?: string | null) => {
        if (s === 'pending' || !s) return 0;
        if (submitted) return 1;
        if (s === 'approved') return 2;
        return 3;
      };
      setRows(
        [...list].sort((a, b) => {
          const rDiff =
            rank(a.application_status, a.application_submitted_at) -
            rank(b.application_status, b.application_submitted_at);
          if (rDiff !== 0) return rDiff;
          return (b.application_submitted_at || b.created_at || '').localeCompare(
            a.application_submitted_at || a.created_at || ''
          );
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load applications');
    } finally {
      setLoading(false);
    }
  }, [isDemo]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      const matchesTab = tabOf(r) === tab;

      const matchesSearch =
        !q ||
        (r.name || '').toLowerCase().includes(q) ||
        String(r.roomNumber || '').toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        (r.father_name || '').toLowerCase().includes(q);

      return matchesTab && matchesSearch;
    });
  }, [rows, tab, searchTerm]);

  const tabCounts = useMemo(() => {
    const counts: Record<FilterTab, number> = { new: 0, active: 0, pending: 0, past: 0, denied: 0 };
    rows.forEach((r) => {
      counts[tabOf(r)] += 1;
    });
    return counts;
  }, [rows]);

  // Open on new signups when there are any, until the owner picks a tab.
  useEffect(() => {
    if (!tabChosen && tabCounts.new > 0) setTab('new');
  }, [tabChosen, tabCounts.new]);

  const tabItems = (
    [
      { id: 'new' as const, label: 'New', hint: 'New signups waiting for a room' },
      { id: 'active' as const, label: 'Active', hint: 'In the PG and filled the form' },
      { id: 'pending' as const, label: 'Pending', hint: 'In the PG, form not filled yet' },
      { id: 'past' as const, label: 'Past', hint: 'Tenants who have left' },
      { id: 'denied' as const, label: 'Denied', hint: 'Applications you denied' },
    ]
  ).filter((item) => item.id === 'active' || item.id === 'pending' || item.id === 'past' || tabCounts[item.id] > 0 || tab === item.id);

  const copyGeneralLink = async () => {
    const url = buildApplicationFormLink();
    await navigator.clipboard.writeText(url);
    setCopiedId('general');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getTenantLink = async (row: CloudTenant): Promise<string> => {
    if (row.application_token) {
      return buildApplicationFormLink(row.application_token);
    }
    const url = await ensureTenantApplicationLink(row.id);
    await refresh();
    return url;
  };

  const handleCopyTenantLink = async (row: CloudTenant) => {
    setError('');
    try {
      const link = await getTenantLink(row);
      await navigator.clipboard.writeText(link);
      setCopiedId(String(row.id));
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err: any) {
      setError(err?.message || 'Could not generate application link');
    }
  };

  const handleWhatsAppTenantLink = async (row: CloudTenant) => {
    setError('');
    try {
      const link = await getTenantLink(row);
      const cleanPhone = (row.phone || '').replace(/\D/g, '').slice(-10);
      const msg =
        `Hi ${row.name}${row.roomNumber ? ` (Room ${row.roomNumber})` : ''}!\n\n` +
        `Please complete your Ashirwad PG Resident Verification & Profile Form using your personal prefilled link:\n` +
        `${link}\n\n` +
        `Your registered details are already prefilled. Please add your Father's Name, Permanent Address, Photo, and ID proof.`;
      const waUrl =
        cleanPhone.length === 10
          ? `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`
          : `https://wa.me/?text=${encodeURIComponent(msg)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setError(err?.message || 'Could not open WhatsApp link');
    }
  };

  const handleDeny = async (row: CloudTenant) => {
    if (!(await confirmDialog(`Deny ${row.name}'s application?`, { description: 'They will not be able to use the tenant portal.', confirmLabel: 'Deny', danger: true }))) return;
    setBusy(true);
    setError('');
    try {
      await rejectCloudTenant(row.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not deny');
    } finally {
      setBusy(false);
    }
  };

  const handleAllot = async () => {
    if (!allotFor) return;
    if (!user?.id) {
      setError('Admin session required.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await approveCloudTenant(
        allotFor.id,
        roomNumber,
        allotRent,
        user.id,
        allotRoomType ? rentPayload(rentChoice) : undefined
      );
      setAllotFor(null);
      setRoomNumber('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not allot room');
    } finally {
      setBusy(false);
    }
  };

  const handlePvr = async (tenant: CloudTenant, mode: 'open' | 'download') => {
    setPvrBusyId(tenant.id);
    setError('');
    try {
      const { buildFilledPvrPdf, downloadPdfBytes, openPdfBytes } = await import('../lib/pvr');
      const bytes = await buildFilledPvrPdf(tenant);
      const safe = (tenant.name || 'applicant').replace(/[^\w]+/g, '_');
      if (mode === 'download') {
        downloadPdfBytes(bytes, `PVR_${safe}.pdf`);
      } else {
        openPdfBytes(bytes, `PVR_${safe}.pdf`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build PVR');
    } finally {
      setPvrBusyId(null);
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300 pb-28 md:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Applications & Resident KYC Links</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Share prefilled application links with current tenants or review new signups & PVR forms.
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={copyGeneralLink}
          className="h-9 text-xs gap-1.5 self-start sm:self-auto"
        >
          {copiedId === 'general' ? (
            <>
              <Check className="size-3.5 text-emerald-600" /> Copied Form Link!
            </>
          ) : (
            <>
              <Link2 className="size-3.5" /> Copy General Application Link
            </>
          )}
        </Button>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 p-1 bg-secondary/40 rounded-lg border border-border w-fit">
          {tabItems.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.hint}
              onClick={() => {
                setTab(item.id);
                setTabChosen(true);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                tab === item.id
                  ? 'bg-background shadow text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {item.label}
              <span className="ml-1 tabular-nums opacity-70">{tabCounts[item.id]}</span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            placeholder="Search name, room, mobile..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-8 h-8 text-xs"
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground -mt-2">
        {tabItems.find((item) => item.id === tab)?.hint}
        {tab === 'pending' ? '. Send each one their form link.' : ''}
      </p>

      {error && <p className="text-xs sm:text-sm text-destructive">{error}</p>}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="rounded-xl border border-border overflow-hidden bg-card">
          {/* Mobile View: Cards */}
          <div className="block sm:hidden divide-y divide-border">
            {filteredRows.length === 0 ? (
              <div className="px-3 py-10 text-center text-xs text-muted-foreground">
                No matching records in this tab.
              </div>
            ) : (
              filteredRows.map((row) => {
                const room = row.roomNumber?.trim();
                const formFilled = hasSubmittedFormDetails(row);
                return (
                  <div key={row.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {photoOf(row) ? (
                          <button
                            type="button"
                            onClick={() => openQuickDoc(photoOf(row)!, row.name || 'Tenant', 'Profile Photo')}
                            className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-primary"
                            aria-label={`View ${row.name} photo`}
                          >
                            <img src={photoOf(row)!} alt={row.name} className="size-10 rounded-full object-cover border border-border" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setViewingTenant(row as unknown as Tenant)}
                            className="size-10 rounded-full bg-secondary flex items-center justify-center font-semibold text-xs shrink-0"
                            aria-label={`Open ${row.name} profile`}
                          >
                            {(row.name || 'U').charAt(0)}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setViewingTenant(row as unknown as Tenant)}
                          className="min-w-0 text-left"
                        >
                          <p className="font-semibold text-xs text-foreground truncate">{row.name}</p>
                          <p className="text-xs text-muted-foreground font-mono">{row.phone || 'No mobile'}</p>
                          {row.father_name && (
                            <p className="text-xs text-muted-foreground truncate">S/O {row.father_name}</p>
                          )}
                        </button>
                      </div>
                      <div className="text-right shrink-0">
                        <Badge variant={formFilled ? 'default' : 'outline'} className="text-xs">
                          {formFilled ? 'Form Filled' : row.application_status || 'pending'}
                        </Badge>
                        {room && (
                          <p className="text-xs font-mono font-semibold text-foreground mt-1">
                            Room {room}
                          </p>
                        )}
                      </div>
                    </div>

                    {(photoOf(row) || row.id_file_1 || row.id_file_2 || row.has_id_file_1 || row.has_id_file_2) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {photoOf(row) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-7 text-xs px-2 gap-1"
                            onClick={() => openQuickDoc(photoOf(row)!, row.name || 'Tenant', 'Profile Photo')}
                          >
                            <ImageIcon className="size-3" /> Photo
                          </Button>
                        )}
                        {(row.id_file_1 || row.has_id_file_1) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-7 text-xs px-2 gap-1"
                            disabled={docLoading === `${row.id}-1`}
                            onClick={() =>
                              openRowFile(row, 'id_file_1', `ID 1 (${row.id_type_1 || 'POI'})`)
                            }
                          >
                            {docLoading === `${row.id}-1` ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <FileText className="size-3" />
                            )}{' '}
                            ID 1
                          </Button>
                        )}
                        {(row.id_file_2 || row.has_id_file_2) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-7 text-xs px-2 gap-1"
                            disabled={docLoading === `${row.id}-2`}
                            onClick={() =>
                              openRowFile(row, 'id_file_2', `ID 2 (${row.id_type_2 || 'POR'})`)
                            }
                          >
                            {docLoading === `${row.id}-2` ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <FileText className="size-3" />
                            )}{' '}
                            ID 2
                          </Button>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/50">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs px-2 gap-1"
                        onClick={() => handleCopyTenantLink(row)}
                      >
                        {copiedId === String(row.id) ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                        {copiedId === String(row.id) ? 'Copied' : 'Copy Link'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs px-2 gap-1 text-emerald-600"
                        onClick={() => handleWhatsAppTenantLink(row)}
                      >
                        <MessageCircle className="size-3" /> Send WA
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs px-2 gap-1"
                        onClick={() => setViewingTenant(row as unknown as Tenant)}
                      >
                        <UserCheck className="size-3" /> Profile
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={pvrBusyId === row.id}
                        className="h-7 text-xs px-2 gap-1"
                        onClick={() => handlePvr(row, 'open')}
                      >
                        <FileText className="size-3" /> PVR
                      </Button>
                      {row.application_status !== 'approved' && (
                        <Button
                          size="sm"
                          disabled={busy}
                          className="h-7 text-xs px-2.5 ml-auto"
                          onClick={() => {
                            setAllotFor(row);
                            setRoomNumber(room || '');
                            setRentAmount(String(row.rentAmount || 6500));
                          }}
                        >
                          Approve
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop / Tablet View: Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-secondary/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">Resident / Applicant</th>
                  <th className="px-3.5 py-2.5 font-medium">Father's Name</th>
                  <th className="px-3.5 py-2.5 font-medium">Mobile</th>
                  <th className="px-3.5 py-2.5 font-medium">Permanent Address</th>
                  <th className="px-3.5 py-2.5 font-medium">Room</th>
                  <th className="px-3.5 py-2.5 font-medium">Prefilled Form Link</th>
                  <th className="px-3.5 py-2.5 font-medium">Decision & PVR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground text-xs">
                      No matching records in this tab.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const room = row.roomNumber?.trim();
                    const formFilled = hasSubmittedFormDetails(row);
                    return (
                      <tr key={row.id} className="hover:bg-muted/30 align-top">
                        <td className="px-3.5 py-2.5">
                          <div
                            className="flex items-center gap-2.5 cursor-pointer group"
                            onClick={() => setViewingTenant(row as unknown as Tenant)}
                          >
                            {photoOf(row) ? (
                              <img src={photoOf(row)!} alt={row.name} className="size-8 rounded-full object-cover border border-border shrink-0" />
                            ) : (
                              <div className="size-8 rounded-full bg-secondary flex items-center justify-center font-semibold text-xs shrink-0">
                                {(row.name || 'U').charAt(0)}
                              </div>
                            )}
                            <div>
                              <p className="font-medium text-xs text-foreground group-hover:underline">{row.name}</p>
                              <p className="text-xs text-muted-foreground">{row.email || 'No email'}</p>
                              <div className="flex items-center gap-1 mt-1">
                                <Badge variant={row.application_status === 'approved' ? 'secondary' : 'outline'} className="text-xs h-4 py-0">
                                  {row.application_status || 'pending'}
                                </Badge>
                                {formFilled && (
                                  <Badge variant="default" className="text-xs h-4 py-0">
                                    KYC Filled
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-xs">{row.father_name || row.emergency_name || '—'}</td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap font-mono text-xs">{row.phone || '—'}</td>
                        <td className="px-3.5 py-2.5 max-w-[200px] text-xs text-muted-foreground">{row.home_address || row.address || '—'}</td>
                        <td className="px-3.5 py-2.5">
                          {room ? <span className="font-mono font-semibold text-xs">#{room}</span> : <span className="text-muted-foreground text-xs">—</span>}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-col gap-1.5 min-w-[120px]">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs gap-1 justify-start"
                              onClick={() => handleCopyTenantLink(row)}
                            >
                              {copiedId === String(row.id) ? (
                                <>
                                  <Check className="size-3 text-emerald-600" /> Copied!
                                </>
                              ) : (
                                <>
                                  <Copy className="size-3" /> Copy Link
                                </>
                              )}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs gap-1 justify-start text-emerald-600"
                              onClick={() => handleWhatsAppTenantLink(row)}
                            >
                              <MessageCircle className="size-3" /> WhatsApp Link
                            </Button>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-col gap-1.5 min-w-[120px]">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs gap-1"
                              disabled={pvrBusyId === row.id}
                              onClick={() => handlePvr(row, 'open')}
                            >
                              {pvrBusyId === row.id ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <Printer className="size-3.5" />
                              )}
                              View PVR
                            </Button>
                            {row.application_status !== 'approved' ? (
                              <Button
                                size="sm"
                                disabled={busy}
                                className="h-7 text-xs"
                                onClick={() => {
                                  setAllotFor(row);
                                  setRoomNumber(room || '');
                                  setRentAmount(String(row.rentAmount || 6500));
                                }}
                              >
                                Approve
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                className="h-7 text-xs"
                                onClick={() => setViewingTenant(row as unknown as Tenant)}
                              >
                                View Profile
                              </Button>
                            )}
                            {row.application_status !== 'rejected' && row.application_status !== 'approved' && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                className="h-7 text-xs text-destructive hover:text-destructive"
                                onClick={() => handleDeny(row)}
                              >
                                Deny
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={!!allotFor} onOpenChange={(open) => { if (!open) setAllotFor(null); }}>
        <DialogContent>
          {allotFor && (
            <>
              <DialogHeader>
                <DialogTitle>Approve {allotFor.name}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Room number</Label>
                  <Input value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} placeholder="e.g. 101" />
                </div>
                {allotRoomType ? (
                  <RentFields roomType={allotRoomType} value={rentChoice} onChange={setRentChoice} rates={rates} />
                ) : (
                  <div className="space-y-2">
                    <Label>Monthly rent (₹)</Label>
                    <Input type="number" min={1} value={rentAmount} onChange={(e) => setRentAmount(e.target.value)} />
                    {roomNumber.trim() && (
                      <p className="text-xs text-muted-foreground">
                        Room {roomNumber.trim()} isn't in your room list, so enter the rent by hand.
                      </p>
                    )}
                  </div>
                )}
                {error && <p className="text-sm text-destructive">{error}</p>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setAllotFor(null)}>Cancel</Button>
                  <Button onClick={handleAllot} disabled={busy}>
                    {busy && <Loader2 className="size-4 animate-spin" />}
                    Approve & assign room
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <TenantDetailsModal
        isOpen={!!viewingTenant}
        onClose={() => setViewingTenant(null)}
        tenant={viewingTenant}
      />

      <DocumentPreviewModal
        url={previewDoc?.url || null}
        title={previewDoc?.title}
        filename={previewDoc?.filename}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  );
};

export default Applications;
