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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Applications</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Approve a signup (assign a room) or deny it. Tenants can use the portal only after approval.
        </p>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-secondary/40 text-left">
              <tr>
                <th className="px-3 py-3 font-medium">Name</th>
                <th className="px-3 py-3 font-medium">Father's Name</th>
                <th className="px-3 py-3 font-medium">Mobile</th>
                <th className="px-3 py-3 font-medium">Permanent address</th>
                <th className="px-3 py-3 font-medium">Room No.</th>
                <th className="px-3 py-3 font-medium">Decision</th>
                <th className="px-3 py-3 font-medium">Police verification</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">
                    No applications yet.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const room = row.roomNumber?.trim();
                  return (
                    <tr key={row.id} className="border-t border-border align-top">
                      <td className="px-3 py-3">
                        <p className="font-medium uppercase">{row.name}</p>
                        <p className="text-xs text-muted-foreground">{row.email}</p>
                        <Badge variant="outline" className="mt-1 text-[10px]">
                          {row.application_status || 'pending'}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 uppercase">{row.father_name || row.emergency_name || '—'}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{row.phone || '—'}</td>
                      <td className="px-3 py-3 max-w-[220px]">{row.home_address || row.address || '—'}</td>
                      <td className="px-3 py-3">
                        {room ? <p className="font-semibold">{room}</p> : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-2 min-w-[140px]">
                          {row.application_status !== 'approved' && (
                            <Button
                              size="sm"
                              disabled={busy}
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
                              onClick={() => handleDeny(row)}
                            >
                              Deny
                            </Button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-2 min-w-[150px]">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={pvrBusyId === row.id}
                            onClick={() => handlePvr(row, 'open')}
                          >
                            {pvrBusyId === row.id ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
                            Open PVR
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={pvrBusyId === row.id}
                            onClick={() => handlePvr(row, 'download')}
                          >
                            <Printer className="size-4" />
                            Print / save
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
