import { mobileKey } from '../supabase/functions/pg-api/kyc';
import { toast } from '../lib/toast';
import { getDemoTableData } from '../lib/demoData';
import { DepositMethod } from './SecurityDeposit';
import React, { useState, useEffect } from 'react';
import { X, Save, Loader2, User, Phone, Mail, Home, Calendar, IndianRupee } from 'lucide-react';
import { RoomStatus, Room } from '../types';
import { trackEvent } from '../lib/analytics';
import { apiRequest, invalidateTables } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_RENT_RATES, RentChoice, RentRates, finalRent, loadRentRates, rentPayload } from '../lib/rent';
import RentFields from './RentFields';

interface AddTenantModalProps {
  initialRoom?: string;
  isOpen: boolean;
  onClose: () => void;
}

const AddTenantModal: React.FC<AddTenantModalProps> = ({ isOpen, onClose, initialRoom }) => {
  const { user, isDemo } = useAuth();
  const [depositMethod, setDepositMethod] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [availableRooms, setAvailableRooms] = useState<Room[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [error, setError] = useState('');
  const [rates, setRates] = useState<RentRates>(DEFAULT_RENT_RATES);
  const [rentChoice, setRentChoice] = useState<RentChoice>({ occupancy: 'bed', usesGeyser: false, customRent: '' });

  const [formData, setFormData] = useState({
    name: '',
    roomNumber: '',
    phone: '',
    email: '',
    rentAmount: '',
    joinDate: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }),
  });

  useEffect(() => {
    if (isOpen) {
      setDepositMethod('');
      fetchRooms();
      if (!isDemo) loadRentRates().then(setRates);
      setRentChoice({ occupancy: 'bed', usesGeyser: false, customRent: '' });
      setFormData({
        name: '',
        roomNumber: initialRoom || '',
        phone: '',
        email: '',
        rentAmount: '',
        joinDate: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }),
      });
      setError('');
    }
  }, [isOpen, isDemo, initialRoom]);

  const fetchRooms = async () => {
    setLoadingRooms(true);
    try {
      const res = isDemo ? { data: getDemoTableData('rooms') } : await apiRequest<{ data: any[] }>('/admin/table?name=rooms');
      const data = res?.data || [];

      const mappedRooms: Room[] = data
        .map((r: any) => ({
          id: r.id,
          number: r.number,
          type: r.type,
          status: r.status,
          price: r.price,
          floor: r.floor,
          capacity: r.capacity || 1,
          currentOccupancy: r.current_occupancy || 0,
        }))
        .sort((a, b) => String(a.number).localeCompare(String(b.number)));

      const filtered = mappedRooms.filter((r) => {
        const hasSpace = r.currentOccupancy < r.capacity;
        const isValidStatus = [RoomStatus.AVAILABLE, RoomStatus.OCCUPIED].includes(r.status);
        return hasSpace && isValidStatus;
      });

      setAvailableRooms(filtered);
    } catch (err: any) {
      console.error('❌ Error fetching rooms:', err);
      setError(err?.message || 'Failed to load rooms');
    } finally {
      setLoadingRooms(false);
    }
  };

  if (!isOpen) return null;

  const selectedRoomType = availableRooms.find((r) => String(r.number) === String(formData.roomNumber))?.type;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo) {
      setError('Demo Mode: Cannot add tenants.');
      return;
    }
    if (!user) {
      setError('Admin session required. Please log in again.');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      if (!formData.name.trim() || !formData.phone) {
        throw new Error('Please fill in all required fields');
      }

      const phone = mobileKey(formData.phone);
      if (!phone) throw new Error('Enter a 10-digit Indian mobile number, optionally with +91.');
      if (formData.roomNumber && !selectedRoomType) throw new Error('This room is no longer available. Reopen Rooms.');
      await apiRequest('/admin/tenants', {
        method: 'POST',
        body: JSON.stringify({
          depositMethod,
          name: formData.name.trim(),
          roomNumber: formData.roomNumber || null,
          phone,
          email: formData.email.toLowerCase().trim(),
          rentAmount: finalRent(selectedRoomType, rentChoice, rates) ?? (Number(rentChoice.customRent) || 0),
          ...(formData.roomNumber ? rentPayload(rentChoice) : {}),
          joinDate: formData.joinDate,
        }),
      });

      trackEvent('tenant_added');
      invalidateTables('tenants', 'rooms', 'applications', 'room_history');
      toast.success(formData.email.trim() ? 'Tenant added. KYC will match this mobile and email.' : 'Tenant added. Share the personal KYC link from Resident actions.');
      onClose();
    } catch (err: any) {
      console.error('❌ Failed to add tenant:', err);
      setError(err?.message || 'Failed to add tenant');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-in fade-in duration-200" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-card w-full sm:max-w-md rounded-t-[28px] sm:rounded-2xl shadow-2xl border-t sm:border border-border flex flex-col max-h-[92dvh] sm:max-h-[90dvh] overflow-hidden animate-in slide-in-from-bottom-10 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-300 ease-out">
        <div className="pt-2.5 pb-0.5 flex justify-center sm:hidden shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-border" />
        </div>
        {/* Header */}
        <div className="flex justify-between items-center gap-3 px-5 pt-2 pb-3 sm:pt-5 sm:pb-4 border-b border-border/70 shrink-0">
          <h3 className="text-xl sm:text-lg font-semibold tracking-tight text-foreground">Add tenant{initialRoom ? ' · Room ' + initialRoom : ''}</h3>
          <button 
            onClick={onClose} 
            className="size-9 rounded-full bg-secondary text-foreground hover:bg-secondary/80 flex items-center justify-center shrink-0 transition-colors" aria-label="Close"
            type="button"
          >
            <X className="size-4" />
          </button>
        </div>
        
        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
          {/* Name */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <User className="w-3 h-3" />
              Full Name *
            </label>
            <input 
              required
              type="text"
              value={formData.name}
              onChange={e => setFormData({...formData, name: e.target.value})}
              className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
              placeholder="John Doe"
            />
          </div>

          {/* Email */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <Mail className="w-3 h-3" />
              Email address (optional)
            </label>
            <input 
              type="email"
              value={formData.email}
              onChange={e => setFormData({...formData, email: e.target.value})}
              className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
              placeholder="john@example.com"
            />
          </div>

          {/* Phone */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <Phone className="w-3 h-3" />
              Phone Number *
            </label>
            <input 
              required
              type="tel"
              value={formData.phone}
              onChange={e => setFormData({...formData, phone: e.target.value})}
              className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
              placeholder="9876543210"
              maxLength={20}
            />
            <p className="text-xs text-muted-foreground">
              {formData.email.trim() ? 'Use this mobile and email on the KYC form to match this tenant automatically.' : 'Without email, share the private KYC link from Resident actions so the tenant can set their login email securely.'}
            </p>
          </div>

          {/* Room and Rent */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <Home className="w-3 h-3" />
                Room
              </label>
              <select 
                disabled={!!initialRoom || loadingRooms}
                value={formData.roomNumber}
                onChange={e => {
                  const selectedRoom = availableRooms.find(r => String(r.number) === e.target.value);
                  setFormData({ ...formData, roomNumber: e.target.value });
                  if (selectedRoom && selectedRoom.type !== 'Double') {
                    setRentChoice({ ...rentChoice, occupancy: 'bed' });
                  }
                }}
                className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none cursor-pointer"
              >
                {initialRoom && !selectedRoomType ? <option value={initialRoom}>#{initialRoom} {loadingRooms ? '' : '· unavailable'}</option> : <option value="">No Room</option>}
                {loadingRooms ? (
                  <option disabled>Loading...</option>
                ) : availableRooms.length === 0 ? (
                  <option disabled>No rooms available</option>
                ) : (
                  availableRooms.map(room => (
                    <option key={room.id} value={room.number}>
                      #{room.number} ({room.currentOccupancy}/{room.capacity})
                    </option>
                  ))
                )}
              </select>
            </div>

          </div>

          {formData.roomNumber && (
            <RentFields roomType={selectedRoomType} value={rentChoice} onChange={setRentChoice} rates={rates} />
          )}

          {/* Join Date */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              Join Date
            </label>
            <input 
              required
              type="date"
              value={formData.joinDate}
              onChange={e => setFormData({...formData, joinDate: e.target.value})}
              className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
            />
          </div>

          {/* Error */}
          {error && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-xs text-destructive">
              {error}
            </div>
          )}

          <DepositMethod value={depositMethod} onChange={setDepositMethod}/>
          {/* Submit */}
          <button 
            type="submit" 
            disabled={isSubmitting || loadingRooms}
            className="w-full bg-primary text-primary-foreground py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Adding Tenant...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                Add Tenant
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default AddTenantModal;
