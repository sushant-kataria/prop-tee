import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { BedDouble, Users, IndianRupee, Phone, MessageCircle, CheckCircle2, AlertCircle } from 'lucide-react';
import { Room, Tenant } from '../types';

interface RoomDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  room: Room | null;
  tenants: Tenant[];
  onSelectTenant?: (tenant: Tenant) => void;
}

export const RoomDetailsModal: React.FC<RoomDetailsModalProps> = ({
  isOpen,
  onClose,
  room,
  tenants,
  onSelectTenant,
}) => {
  if (!room) return null;

  const roomNum = room.number || (room as any).room_number || '';
  const roomTenants = tenants.filter(
    (t) => String(t.roomNumber) === String(roomNum) && t.status !== 'Left'
  );
  const capacity =
    Number(room.capacity) ||
    (room.type?.toLowerCase().includes('double') ? 2 : room.type?.toLowerCase().includes('triple') ? 3 : 1);
  const dbOccupancy = Number((room as any).current_occupancy ?? room.currentOccupancy ?? 0);
  const effectiveOccupied = Math.min(
    capacity,
    room.status === 'Occupied' ? Math.max(roomTenants.length, dbOccupancy, capacity) : Math.max(roomTenants.length, dbOccupancy)
  );
  const vacantBeds = Math.max(0, capacity - effectiveOccupied);
  const isFullyOccupied = vacantBeds === 0;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg p-5 sm:p-6 max-h-[85vh] flex flex-col overflow-hidden">
        <DialogHeader className="space-y-1.5 pr-6">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <BedDouble className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-lg sm:text-xl font-bold text-foreground">
                Room #{roomNum}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {room.type || 'Standard Room'} • Floor {room.floor || 1}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Room Quick Info Banner */}
        <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-secondary/50 border border-border">
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Monthly Rent</p>
            <p className="text-base font-bold font-mono text-foreground flex items-center gap-0.5 mt-0.5">
              <IndianRupee className="size-3.5" />
              {Number(room.price || 0).toLocaleString()}
              <span className="text-[11px] font-sans font-normal text-muted-foreground">/bed</span>
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Occupancy Status</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <Badge variant={isFullyOccupied ? 'default' : vacantBeds === capacity ? 'outline' : 'secondary'} className="text-[10px]">
                {roomTenants.length} / {capacity} Beds Occupied
              </Badge>
            </div>
          </div>
        </div>

        {vacantBeds > 0 ? (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span><strong>{vacantBeds} bed{vacantBeds > 1 ? 's' : ''} vacant</strong> and available for new tenant booking.</span>
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-secondary text-xs text-muted-foreground flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>Room is fully occupied at maximum capacity ({capacity} beds).</span>
          </div>
        )}

        <Separator className="my-1" />

        {/* Current Occupants Section */}
        <div className="space-y-2 flex-1 overflow-y-auto pr-1">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Users className="size-3.5" />
            Current Tenants in Room {roomNum} ({roomTenants.length})
          </h4>

          {roomTenants.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-xl bg-card">
              No tenants currently assigned to this room.
            </div>
          ) : (
            <div className="space-y-2">
              {roomTenants.map((tenant) => (
                <div
                  key={tenant.id}
                  className="p-3 rounded-xl border border-border bg-card hover:bg-accent/50 transition-colors flex items-center justify-between gap-2.5"
                >
                  <div
                    className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
                    onClick={() => onSelectTenant && onSelectTenant(tenant)}
                  >
                    <div className="size-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                      {(tenant.name || 'U').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-xs sm:text-sm text-foreground truncate hover:underline">
                        {tenant.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground font-mono">
                        Rent: ₹{Number(tenant.rentAmount || 0).toLocaleString()} • Status:{' '}
                        <span className={tenant.rentStatus === 'Paid' ? 'text-emerald-600 font-bold' : 'text-amber-600 font-bold'}>
                          {tenant.rentStatus || 'Pending'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {tenant.phone && (
                      <a
                        href={`https://wa.me/91${tenant.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                          `Hello ${tenant.name}, message from Ashirwad PG regarding Room ${roomNum}...`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 bg-emerald-600/10 text-emerald-600 hover:bg-emerald-600 hover:text-white rounded-lg transition-colors"
                        title="WhatsApp Tenant"
                      >
                        <MessageCircle className="size-3.5" />
                      </a>
                    )}
                    {onSelectTenant && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs px-2"
                        onClick={() => onSelectTenant(tenant)}
                      >
                        Profile
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default RoomDetailsModal;
