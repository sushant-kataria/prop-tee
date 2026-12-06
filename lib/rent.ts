import { apiRequest } from './api';

export type Occupancy = 'bed' | 'whole_room';

export interface RentRates {
  single: number;
  doubleBed: number;
  doubleWhole: number;
  tripleBed: number;
  geyser: number;
}

export const DEFAULT_RENT_RATES: RentRates = {
  single: 6500,
  doubleBed: 4500,
  doubleWhole: 8000,
  tripleBed: 3500,
  geyser: 300,
};

export interface RentChoice {
  occupancy: Occupancy;
  usesGeyser: boolean;
  /** Empty string means "use the rates". */
  customRent: string;
}

export function ratesFromSettings(s: any): RentRates {
  const num = (v: unknown, fallback: number) =>
    v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : fallback;
  return {
    single: num(s?.rate_single, DEFAULT_RENT_RATES.single),
    doubleBed: num(s?.rate_double_bed, DEFAULT_RENT_RATES.doubleBed),
    doubleWhole: num(s?.rate_double_whole, DEFAULT_RENT_RATES.doubleWhole),
    tripleBed: num(s?.rate_triple_bed, DEFAULT_RENT_RATES.tripleBed),
    geyser: num(s?.geyser_charge, DEFAULT_RENT_RATES.geyser),
  };
}

let cachedRates: Promise<RentRates> | null = null;

/** Loads the rates from settings once per page load. */
export function loadRentRates(force = false): Promise<RentRates> {
  if (!cachedRates || force) {
    cachedRates = apiRequest<{ data: any }>('/admin/table?name=settings')
      .then((res) => ratesFromSettings(res?.data))
      .catch(() => DEFAULT_RENT_RATES);
  }
  return cachedRates;
}

export function baseRent(roomType: string | undefined | null, occupancy: Occupancy, rates: RentRates): number | null {
  switch (roomType) {
    case 'Single':
      return rates.single;
    case 'Double':
      return occupancy === 'whole_room' ? rates.doubleWhole : rates.doubleBed;
    case 'Triple':
      return rates.tripleBed;
    default:
      return null;
  }
}

/** The rent the rates give, or null when the room type is unknown. Ignores any custom rent. */
export function ratedRent(roomType: string | undefined | null, choice: RentChoice, rates: RentRates): number | null {
  const base = baseRent(roomType, roomType === 'Double' ? choice.occupancy : 'bed', rates);
  if (base === null) return null;
  return base + (choice.usesGeyser ? rates.geyser : 0);
}

/** The rent this tenant will pay: the custom rent when set, otherwise the rates. */
export function finalRent(roomType: string | undefined | null, choice: RentChoice, rates: RentRates): number | null {
  if (choice.customRent.trim() !== '' && Number.isFinite(Number(choice.customRent))) {
    return Number(choice.customRent);
  }
  return ratedRent(roomType, choice, rates);
}

/** "Bed in double room ₹4,500 + geyser ₹300" */
export function describeRent(
  roomType: string | undefined | null,
  choice: Pick<RentChoice, 'occupancy' | 'usesGeyser'> & { customRent?: string | number | null },
  rates: RentRates
): string {
  if (choice.customRent !== undefined && choice.customRent !== null && String(choice.customRent).trim() !== '') {
    return 'Custom rent';
  }
  const occ = roomType === 'Double' ? choice.occupancy : 'bed';
  const base = baseRent(roomType, occ, rates);
  if (base === null) return '';
  const label =
    roomType === 'Single'
      ? 'Single room'
      : roomType === 'Double'
      ? occ === 'whole_room'
        ? 'Whole double room'
        : 'Bed in double room'
      : 'Bed in triple room';
  const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  return choice.usesGeyser ? `${label} ${inr(base)} + geyser ${inr(rates.geyser)}` : `${label} ${inr(base)}`;
}

export function choiceFromTenant(t: any): RentChoice {
  return {
    occupancy: t?.occupancy === 'whole_room' ? 'whole_room' : 'bed',
    usesGeyser: Boolean(t?.uses_geyser),
    customRent:
      t?.rent_override !== null && t?.rent_override !== undefined ? String(t.rent_override) : '',
  };
}

/** Fields to send to pg-api for a rent choice. */
export function rentPayload(choice: RentChoice) {
  return {
    occupancy: choice.occupancy,
    uses_geyser: choice.usesGeyser,
    rent_override: choice.customRent.trim() === '' ? null : Number(choice.customRent),
  };
}
