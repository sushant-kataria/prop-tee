import React from 'react';
import { RentChoice, RentRates, describeRent, finalRent } from '../lib/rent';

interface RentFieldsProps {
  roomType?: string | null;
  value: RentChoice;
  onChange: (next: RentChoice) => void;
  rates: RentRates;
}

/**
 * Bed or whole room (double rooms only), geyser yes/no, and an optional custom rent.
 * Shows the rent these work out to.
 */
const RentFields: React.FC<RentFieldsProps> = ({ roomType, value, onChange, rates }) => {
  const rent = finalRent(roomType, value, rates);
  const custom = value.customRent.trim() !== '';
  const inputClass =
    'w-full px-3 py-2 bg-secondary/50 border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none';

  return (
    <div className="p-3 rounded-lg border border-border bg-secondary/20 space-y-2.5">
      {roomType === 'Double' && (
        <div className="grid grid-cols-2 gap-2">
          {(['bed', 'whole_room'] as const).map((occ) => (
            <button
              key={occ}
              type="button"
              onClick={() => onChange({ ...value, occupancy: occ })}
              className={`px-2 py-2 rounded-lg border text-xs font-medium ${
                value.occupancy === occ ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground'
              }`}
            >
              {occ === 'bed' ? `One bed (₹${rates.doubleBed.toLocaleString('en-IN')})` : `Whole room (₹${rates.doubleWhole.toLocaleString('en-IN')})`}
            </button>
          ))}
        </div>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={value.usesGeyser}
          onChange={(e) => onChange({ ...value, usesGeyser: e.target.checked })}
        />
        Uses geyser (+₹{rates.geyser.toLocaleString('en-IN')})
      </label>

      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">Monthly rent</p>
          <p className="text-lg font-bold font-mono">
            {rent === null ? 'Pick a room' : `₹${rent.toLocaleString('en-IN')}`}
          </p>
          {!custom && rent !== null && (
            <p className="text-[11px] text-muted-foreground">{describeRent(roomType, value, rates)}</p>
          )}
        </div>
        <div className="w-32">
          <label className="text-[10px] font-semibold uppercase text-muted-foreground block mb-1">Custom rent</label>
          <input
            type="number"
            min="0"
            step="100"
            value={value.customRent}
            onChange={(e) => onChange({ ...value, customRent: e.target.value })}
            placeholder="Use rates"
            className={inputClass}
          />
        </div>
      </div>
    </div>
  );
};

export default RentFields;
