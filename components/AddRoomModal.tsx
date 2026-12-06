import React, { useState, useEffect } from 'react';
import { X, Save, Loader2 } from 'lucide-react';
import { RoomType, RoomStatus } from '../types';
import { trackEvent } from '../lib/analytics';
import { apiRequest, invalidateTables } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface AddRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const AddRoomModal: React.FC<AddRoomModalProps> = ({ isOpen, onClose }) => {
  const { user, isDemo } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    number: '',
    type: RoomType.SINGLE,
    price: '',
    floor: '',
    status: RoomStatus.AVAILABLE,
  });

  useEffect(() => {
    if (isOpen) {
      setFormData({
        number: '',
        type: RoomType.SINGLE,
        price: '',
        floor: '',
        status: RoomStatus.AVAILABLE,
      });
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const getCapacity = (type: RoomType): number => {
    switch (type) {
      case RoomType.SINGLE:
        return 1;
      case RoomType.DOUBLE:
        return 2;
      case RoomType.TRIPLE:
        return 3;
      default:
        return 1;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo) {
      setError('Demo Mode: Cannot add rooms.');
      return;
    }
    if (!user) {
      setError('Admin session required. Please log in again.');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const capacity = getCapacity(formData.type);

      await apiRequest('/admin/rooms', {
        method: 'POST',
        body: JSON.stringify({
          number: formData.number,
          type: formData.type,
          price: Number(formData.price),
          floor: Number(formData.floor),
          status: formData.status,
          capacity,
        }),
      });

      trackEvent('room_added');
      invalidateTables('rooms');
      onClose();
    } catch (err: any) {
      console.error('❌ Failed to add room', err);
      setError(err?.message || 'Failed to add room');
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
        <div className="flex justify-between items-center gap-3 px-5 pt-2 pb-3 sm:pt-5 sm:pb-4 border-b border-border/70 shrink-0">
          <h3 className="text-xl sm:text-lg font-semibold tracking-tight text-foreground">Add room</h3>
          <button 
            onClick={onClose} 
            className="size-9 rounded-full bg-secondary text-foreground hover:bg-secondary/80 flex items-center justify-center shrink-0 transition-colors" aria-label="Close"
            type="button"
          >
            <X className="size-4" />
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground uppercase">
                Room Number *
              </label>
              <input 
                required
                type="text"
                value={formData.number}
                onChange={e => setFormData({...formData, number: e.target.value})}
                className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
                placeholder="e.g. 204"
              />
            </div>
            
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground uppercase">
                Floor *
              </label>
              <input 
                required
                type="number"
                min="0"
                value={formData.floor}
                onChange={e => setFormData({...formData, floor: e.target.value})}
                className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
                placeholder="e.g. 2"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground uppercase">
              Room Type *
            </label>
            <select 
              value={formData.type}
              onChange={e => setFormData({...formData, type: e.target.value as RoomType})}
              className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
            >
              <option value={RoomType.SINGLE}>Single (1 Person)</option>
              <option value={RoomType.DOUBLE}>Double (2 People)</option>
              <option value={RoomType.TRIPLE}>Triple (3 People)</option>
            </select>
            <p className="text-[10px] text-muted-foreground">
              Capacity is automatically set: Single=1, Double=2, Triple=3
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground uppercase">
              Price (₹/month) *
            </label>
            <input 
              required
              type="number"
              min="0"
              step="100"
              value={formData.price}
              onChange={e => setFormData({...formData, price: e.target.value})}
              className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
              placeholder="e.g. 15000"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground uppercase">
              Initial Status *
            </label>
            <select 
              value={formData.status}
              onChange={e => setFormData({...formData, status: e.target.value as RoomStatus})}
              className="w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
            >
              <option value={RoomStatus.AVAILABLE}>Available</option>
              <option value={RoomStatus.OCCUPIED}>Occupied</option>
              <option value={RoomStatus.MAINTENANCE}>Maintenance</option>
            </select>
          </div>

          {/* Error Display */}
          {error && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-xs text-destructive">
              {error}
            </div>
          )}

          <button 
            type="submit" 
            disabled={isSubmitting}
            className="w-full bg-primary text-primary-foreground py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin"/>
                Saving...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                Save Room
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default AddRoomModal;
