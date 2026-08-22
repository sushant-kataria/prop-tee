import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Loader2, Printer } from 'lucide-react';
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
  listAllApplications,
  rejectCloudTenant,
  type CloudTenant,
} from '../lib/cloudTenants';
import { buildFilledPvrPdf, downloadPdfBytes, openPdfBytes } from '../lib/pvr';

const Applications: React.FC = () => {
  const { user } = useAuth();
  const [rows, setRows] = useState<CloudTenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [allotFor, setAllotFor] = useState<CloudTenant | null>(null);
  const [roomNumber, setRoomNumber] = useState('');
  const [rentAmount, setRentAmount] = useState('6500');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pvrBusyId, setPvrBusyId] = useState<string | number | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listAllApplications();
      const rank = (s?: string | null) => (s === 'pending' || !s ? 0 : s === 'approved' ? 1 : 2);
      setRows([...list].sort((a, b) => rank(a.application_status) - rank(b.application_status)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load applications');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleDeny = async (row: CloudTenant) => {
    if (!window.confirm(`Deny application for ${row.name}? They will not be able to use the tenant portal.`)) return;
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
      await approveCloudTenant(allotFor.id, roomNumber, Number(rentAmount) || 6500, user.id);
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
      const bytes = await buildFilledPvrPdf(tenant);
      const safe = (tenant.name || 'applicant').replace(/[^\w]+/g, '_');
      if (mode === 'download') {
        downloadPdfBytes(bytes, `PVR_${safe}.pdf`);
      } else {
        openPdfBytes(bytes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build PVR');
    } finally {
      setPvrBusyId(null);
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300 pb-28 md:pb-12">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Applications</h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
          Approve a signup (assign a room) or deny it. Tenants can use the portal only after approval.
        </p>
      </div>

      {error && <p className="text-xs sm:text-sm text-destructive">{error}</p>}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="rounded-xl border border-border overflow-hidden bg-card">
          {/* Mobile View: Cards */}
          <div className="block sm:hidden divide-y divide-border">
            {rows.length === 0 ? (
              <div className="px-3 py-10 text-center text-xs text-muted-foreground">
                No applications yet.
              </div>
            ) : (
              rows.map((row) => {
                const room = row.roomNumber?.trim();
                return (
                  <div key={row.id} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-xs text-foreground uppercase">{row.name}</p>
                        <p className="text-[10px] text-muted-foreground">{row.email}</p>
                        <p className="text-[10px] text-muted-foreground font-mono mt-0.5">{row.phone || 'No mobile'}</p>
                      </div>
                      <div className="text-right">
                        <Badge variant={row.application_status === 'approved' ? 'default' : 'outline'} className="text-[10px]">
                          {row.application_status || 'pending'}
                        </Badge>
                        {room && (
                          <p className="text-[10px] font-mono font-bold text-foreground mt-1">
                            Room {room}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-border/50">
                      {row.application_status !== 'approved' && (
                        <Button
                          size="sm"
                          disabled={busy}
                          className="flex-1 h-8 text-xs font-semibold"
                          onClick={() => {
                            setAllotFor(row);
                            setRoomNumber(room || '');
                            setRentAmount(String(row.rentAmount || 6500));
                          }}
                        >
                          Approve
                        </Button>
                      )}
                      {row.application_status === 'approved' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          className="flex-1 h-8 text-xs"
                          onClick={() => {
                            setAllotFor(row);
                            setRoomNumber(room || '');
                            setRentAmount(String(row.rentAmount || 6500));
                          }}
                        >
                          Change Room
                        </Button>
                      )}
                      {row.application_status !== 'rejected' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          className="h-8 text-xs text-destructive hover:text-destructive"
                          onClick={() => handleDeny(row)}
                        >
                          Deny
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={pvrBusyId === row.id}
                        className="h-8 text-xs px-2"
                        title="Police Verification PDF"
                        onClick={() => handlePvr(row, 'open')}
                      >
                        <FileText className="size-3.5" />
                      </Button>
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
                  <th className="px-3.5 py-2.5 font-medium">Applicant</th>
                  <th className="px-3.5 py-2.5 font-medium">Father's Name</th>
                  <th className="px-3.5 py-2.5 font-medium">Mobile</th>
                  <th className="px-3.5 py-2.5 font-medium">Permanent Address</th>
                  <th className="px-3.5 py-2.5 font-medium">Room No.</th>
                  <th className="px-3.5 py-2.5 font-medium">Decision</th>
                  <th className="px-3.5 py-2.5 font-medium">PVR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground text-xs">
                      No applications yet.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const room = row.roomNumber?.trim();
                    return (
                      <tr key={row.id} className="hover:bg-muted/30 align-top">
                        <td className="px-3.5 py-2.5">
                          <p className="font-medium uppercase text-xs text-foreground">{row.name}</p>
                          <p className="text-[10px] text-muted-foreground">{row.email}</p>
                          <Badge variant="outline" className="mt-1 text-[9px] h-4 py-0">
                            {row.application_status || 'pending'}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-2.5 uppercase text-xs">{row.father_name || row.emergency_name || '—'}</td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap font-mono text-xs">{row.phone || '—'}</td>
                        <td className="px-3.5 py-2.5 max-w-[200px] text-xs text-muted-foreground">{row.home_address || row.address || '—'}</td>
                        <td className="px-3.5 py-2.5">
                          {room ? <span className="font-mono font-semibold text-xs">#{room}</span> : <span className="text-muted-foreground text-xs">—</span>}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-col gap-1.5 min-w-[110px]">
                            {row.application_status !== 'approved' && (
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
                            )}
                            {row.application_status === 'approved' && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                className="h-7 text-xs"
                                onClick={() => {
                                  setAllotFor(row);
                                  setRoomNumber(room || '');
                                  setRentAmount(String(row.rentAmount || 6500));
                                }}
                              >
                                Change room
                              </Button>
                            )}
                            {row.application_status !== 'rejected' && (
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
                <div className="space-y-2">
                  <Label>Monthly rent (₹)</Label>
                  <Input type="number" min={1} value={rentAmount} onChange={(e) => setRentAmount(e.target.value)} />
                </div>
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
    </div>
  );
};

export default Applications;
