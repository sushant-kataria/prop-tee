import { supabase } from './supabase';
import { RoomStatus } from '../types';

export type IdDocType = string;

export const POI_OPTIONS = [
  'Aadhaar Card',
  'Voter Card',
  'Passport',
  'Driving License',
  'Haryana Residence certificate',
  'Any Govt. ID Card',
  'Photograph Passbook of Running bank account (Scheduled Public Sector Banks, Scheduled Private Sector Banks and Regional Rural Banks Only)',
] as const;

export const POR_OPTIONS = [
  'Electricity/Water bill provided by DHBVN/MCG/GMDA OR Electricity/Water/Society Maintenance bill provided by the Developer',
  'Copy of Notarized Rent agreement of 11 months OR registered agreement more than 12 months',
  'Telephone Bill (Landline or Post Paid Mobile Bill)',
  'Proof of Gas Connection',
  'Income Tax Assessment order',
  'Certificate from Employer of reputed companies on letter head',
  'Verification Request letter from employee to DCP/CP GGM (Compulsory for Employee verification)',
  'Parivar Pehchan Patra (PPP)',
] as const;

export const ID_LABELS: Record<string, string> = Object.fromEntries(
  [...POI_OPTIONS, ...POR_OPTIONS].map((label) => [label, label])
);

export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface CloudTenant {
  id: string | number;
  name: string;
  email: string;
  phone: string;
  roomNumber?: string | null;
  rentAmount?: number | null;
  rentStatus?: string;
  status?: string;
  address?: string;
  application_status?: ApplicationStatus | null;
  photo?: string | null;
  id_type_1?: IdDocType | null;
  id_file_1?: string | null;
  id_type_2?: IdDocType | null;
  id_file_2?: string | null;
  home_address?: string | null;
  father_name?: string | null;
  emergency_name?: string | null;
  emergency_phone?: string | null;
  office_name?: string | null;
  office_address?: string | null;
  auth_user_id?: string | null;
  owner_id?: string | null;
  joinDate?: string | null;
  created_at?: string;
  approved_at?: string | null;
  rejected_at?: string | null;
}

export function isApprovedTenant(tenant: CloudTenant | null | undefined): boolean {
  if (!tenant) return false;
  const app = tenant.application_status;
  if (app === 'pending' || app === 'rejected') return false;
  return true;
}

export function applicationGateMessage(tenant: CloudTenant): string {
  if (tenant.application_status === 'pending') {
    return 'Your application is with the admin. You will get access after a room is assigned.';
  }
  if (tenant.application_status === 'rejected') {
    return 'This application was not approved. Contact the property office.';
  }
  return '';
}

export async function getTenantByEmail(email: string): Promise<CloudTenant | null> {
  const { data, error } = await supabase
    .from('tenants')
    .select('*')
    .eq('email', email.toLowerCase().trim())
    .maybeSingle();
  if (error) throw error;
  return data as CloudTenant | null;
}

export async function getTenantForAuth(userId?: string | null, email?: string | null): Promise<CloudTenant | null> {
  if (userId) {
    const { data, error } = await supabase
      .from('tenants')
      .select('*')
      .eq('auth_user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (data) return data as CloudTenant;
  }
  if (email) return getTenantByEmail(email);
  return null;
}

export async function listPendingApplications(): Promise<CloudTenant[]> {
  const { data, error } = await supabase
    .from('tenants')
    .select('*')
    .eq('application_status', 'pending')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as CloudTenant[];
}

export async function listAllApplications(): Promise<CloudTenant[]> {
  const { data, error } = await supabase
    .from('tenants')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as CloudTenant[];
}

export async function listApprovedApplications(): Promise<CloudTenant[]> {
  const { data, error } = await supabase
    .from('tenants')
    .select('*')
    .eq('application_status', 'approved')
    .not('approved_at', 'is', null)
    .order('approved_at', { ascending: false })
    .limit(12);
  if (error) throw error;
  return (data || []) as CloudTenant[];
}

export type PendingApplication = {
  name: string;
  email: string;
  phone: string;
  photo: string;
  idType1: IdDocType;
  idFile1: string;
  idType2?: IdDocType;
  idFile2?: string;
  homeAddress: string;
  fatherName: string;
};

const PENDING_KEY = 'pg_pending_application';

export function savePendingApplication(input: PendingApplication) {
  const write = (payload: PendingApplication) => {
    const raw = JSON.stringify(payload);
    localStorage.setItem(PENDING_KEY, raw);
    sessionStorage.setItem(PENDING_KEY, raw);
  };
  try {
    write(input);
  } catch {
    write({ ...input, photo: '', idFile1: input.idFile1 ? 'uploaded' : '', idFile2: input.idFile2 ? 'uploaded' : '' });
  }
}

export function readPendingApplication(): PendingApplication | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY) || sessionStorage.getItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as PendingApplication) : null;
  } catch {
    return null;
  }
}

export function clearPendingApplication() {
  localStorage.removeItem(PENDING_KEY);
  sessionStorage.removeItem(PENDING_KEY);
}

function isUuid(value: string | undefined | null): boolean {
  return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function defaultOwnerId(): Promise<string | null> {
  const { data } = await supabase
    .from('tenants')
    .select('owner_id')
    .not('owner_id', 'is', null)
    .limit(1)
    .maybeSingle();
  return data?.owner_id || null;
}

export async function insertPendingTenant(workosUser: { id: string; email: string }): Promise<void> {
  const pending = readPendingApplication();
  const email = (workosUser.email || pending?.email || '').toLowerCase().trim();
  if (!email) return;

  const existing = await getTenantByEmail(email);
  if (existing) {
    await supabase
      .from('tenants')
      .update({ workos_user_id: workosUser.id })
      .eq('id', existing.id);
    clearPendingApplication();
    return;
  }

  const ownerId = await defaultOwnerId();
  const row: Record<string, unknown> = {
    name: (pending?.name || email.split('@')[0]).trim(),
    email,
    phone: pending?.phone?.trim() || '',
    address: pending?.homeAddress?.trim() || '',
    home_address: pending?.homeAddress?.trim() || '',
    father_name: pending?.fatherName?.trim() || '',
    emergency_name: pending?.fatherName?.trim() || '',
    photo: pending?.photo && pending.photo.startsWith('data:image') ? pending.photo : null,
    id_type_1: pending?.idFile1 ? pending.idType1 : pending?.idType2 || null,
    id_file_1: pending?.idFile1 && pending.idFile1.startsWith('data:') ? pending.idFile1 : null,
    id_type_2: pending?.idFile1 && pending.idFile2 ? pending.idType2 : null,
    id_file_2: pending?.idFile1 && pending.idFile2 && pending.idFile2.startsWith('data:') ? pending.idFile2 : null,
    application_status: 'pending',
    status: 'Notice Period',
    rentStatus: 'Pending',
    roomNumber: null,
    rentAmount: 0,
    workos_user_id: workosUser.id,
    joinDate: new Date().toISOString().split('T')[0],
    owner_id: ownerId,
  };

  let { error: insertError } = await supabase.from('tenants').insert(row);
  if (insertError?.message?.toLowerCase().includes('workos_user_id')) {
    const { workos_user_id: _w, ...rest } = row;
    insertError = (await supabase.from('tenants').insert(rest)).error;
  }
  if (insertError?.message?.includes('father_name')) {
    const { father_name: _omit, ...withoutFather } = row;
    insertError = (await supabase.from('tenants').insert(withoutFather)).error;
  }
  if (insertError) {
    const slim = { ...row, photo: '', id_file_1: '', id_file_2: null };
    insertError = (await supabase.from('tenants').insert(slim)).error;
  }
  if (insertError) {
    throw new Error(`WorkOS login succeeded, but the application row failed: ${insertError.message}. Run supabase_applications.sql.`);
  }
  clearPendingApplication();
}

export async function registerCloudTenant(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
  photo: string;
  idType1: IdDocType;
  idFile1: string;
  idType2?: IdDocType;
  idFile2?: string;
  homeAddress: string;
  fatherName: string;
}): Promise<{ needsEmailConfirm: boolean }> {
  const email = input.email.toLowerCase().trim();
  const existing = await getTenantByEmail(email);
  if (existing) {
    throw new Error('An account with this email already exists. Log in instead.');
  }

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password: input.password,
  });
  if (authError) throw new Error(authError.message);
  if (!authData.user) throw new Error('Could not create login. Check email confirmation settings in Supabase.');

  const row = {
    name: input.name.trim(),
    email,
    phone: input.phone.trim(),
    address: input.homeAddress.trim(),
    home_address: input.homeAddress.trim(),
    father_name: input.fatherName.trim(),
    emergency_name: input.fatherName.trim(),
    photo: input.photo,
    id_type_1: input.idFile1 ? input.idType1 : input.idType2,
    id_file_1: input.idFile1 || input.idFile2 || '',
    id_type_2: input.idFile1 && input.idFile2 ? input.idType2 : null,
    id_file_2: input.idFile1 && input.idFile2 ? input.idFile2 : null,
    application_status: 'pending',
    status: 'Notice Period',
    rentStatus: 'Pending',
    roomNumber: null,
    rentAmount: 0,
    auth_user_id: authData.user.id,
    joinDate: new Date().toISOString().split('T')[0],
  };

  let { error: insertError } = await supabase.from('tenants').insert(row);
  if (insertError?.message?.includes('father_name')) {
    const { father_name: _omit, ...withoutFather } = row;
    const retry = await supabase.from('tenants').insert(withoutFather);
    insertError = retry.error;
  }
  if (insertError) {
    throw new Error(`Saved login, but the application row failed: ${insertError.message}. Run supabase_applications.sql in the Supabase SQL editor.`);
  }

  if (authData.session) {
    await supabase.auth.signOut();
  }

  return { needsEmailConfirm: !authData.session };
}

export async function loginCloudTenant(email: string, password: string): Promise<CloudTenant> {
  const clean = email.toLowerCase().trim();
  const { data, error } = await supabase.auth.signInWithPassword({ email: clean, password });
  if (error) throw new Error(error.message);

  const tenant = await getTenantForAuth(data.user?.id, clean);
  if (!tenant) {
    await supabase.auth.signOut();
    throw new Error('No tenant account found for this email.');
  }

  const gate = applicationGateMessage(tenant);
  if (gate) {
    await supabase.auth.signOut();
    throw new Error(gate);
  }

  if (data.user && !tenant.auth_user_id) {
    await supabase.from('tenants').update({ auth_user_id: data.user.id }).eq('id', tenant.id);
  }

  return tenant;
}

export async function loginCloudAdmin(email: string, password: string): Promise<void> {
  const clean = email.toLowerCase().trim();
  const { data, error } = await supabase.auth.signInWithPassword({ email: clean, password });
  if (error) throw new Error(error.message);

  const tenant = await getTenantForAuth(data.user?.id, clean);
  if (tenant) {
    await supabase.auth.signOut();
    throw new Error('This email is a tenant account. Use tenant login.');
  }
}

export async function approveCloudTenant(
  id: string | number,
  roomNumber: string,
  rentAmount: number,
  ownerId: string
): Promise<void> {
  const room = roomNumber.trim();
  if (!room) throw new Error('Assign a room number before approving.');
  if (!Number.isFinite(rentAmount) || rentAmount <= 0) {
    throw new Error('Enter a valid monthly rent.');
  }

  const { data: existing } = await supabase
    .from('tenants')
    .select('roomNumber, application_status, approved_at, owner_id')
    .eq('id', id)
    .maybeSingle();

  const { error } = await supabase
    .from('tenants')
    .update({
      application_status: 'approved',
      status: 'Active',
      roomNumber: room,
      rentAmount,
      owner_id: isUuid(ownerId) ? ownerId : existing?.owner_id || (await defaultOwnerId()),
      approved_at: existing?.approved_at || new Date().toISOString(),
    })
    .eq('id', id);

  if (error) throw new Error(error.message);

  if (existing?.roomNumber === room) return;

  const { data: roomData } = await supabase
    .from('rooms')
    .select('*')
    .eq('number', room)
    .maybeSingle();

  if (roomData) {
    const occupancy = (roomData.current_occupancy || 0) + 1;
    const capacity = roomData.capacity || 1;
    await supabase
      .from('rooms')
      .update({
        current_occupancy: occupancy,
        status: occupancy >= capacity ? RoomStatus.OCCUPIED : RoomStatus.AVAILABLE,
      })
      .eq('id', roomData.id);
  } else {
    await supabase.from('rooms').insert({
      number: room,
      type: 'Single',
      status: RoomStatus.OCCUPIED,
      price: rentAmount,
      floor: 1,
      capacity: 1,
      current_occupancy: 1,
      owner_id: ownerId,
    });
  }
}

export async function rejectCloudTenant(id: string | number): Promise<void> {
  const { error } = await supabase
    .from('tenants')
    .update({
      application_status: 'rejected',
      status: 'Left',
      rejected_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw new Error(error.message);
}
