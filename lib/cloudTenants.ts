import { apiRequest, invalidateTables } from './api';
import { fetchTable, markTableStale } from './tableCache';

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
  has_photo?: boolean;
  has_id_file_1?: boolean;
  has_id_file_2?: boolean;
  home_address?: string | null;
  father_name?: string | null;
  emergency_name?: string | null;
  emergency_phone?: string | null;
  office_name?: string | null;
  office_address?: string | null;
  auth_user_id?: string | null;
  workos_user_id?: string | null;
  owner_id?: string | null;
  joinDate?: string | null;
  created_at?: string;
  approved_at?: string | null;
  rejected_at?: string | null;
  application_token?: string | null;
  application_submitted_at?: string | null;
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

export async function getTenantByEmail(_email: string): Promise<CloudTenant | null> {
  try {
    const me = await apiRequest<{ tenant: CloudTenant | null }>('/me');
    return me?.tenant || null;
  } catch {
    return null;
  }
}

export async function getTenantForAuth(
  _userId?: string | null,
  email?: string | null
): Promise<CloudTenant | null> {
  return getTenantByEmail(email || '');
}

export async function listPendingApplications(): Promise<CloudTenant[]> {
  const all = await listAllApplications();
  return all.filter((t) => t.application_status === 'pending');
}

/** Applications without ID scans (see lib/tenantFiles for opening one). Always a fresh copy. */
export async function listAllApplications(): Promise<CloudTenant[]> {
  markTableStale('applications');
  const data = await fetchTable<CloudTenant[] | null>('applications');
  return data || [];
}

export async function listApprovedApplications(): Promise<CloudTenant[]> {
  const all = await listAllApplications();
  return all
    .filter((t) => t.application_status === 'approved' && Boolean(t.approved_at))
    .slice(0, 12);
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
    write({
      ...input,
      photo: '',
      idFile1: input.idFile1 ? 'uploaded' : '',
      idFile2: input.idFile2 ? 'uploaded' : '',
    });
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

export async function insertPendingTenant(workosUser: {
  id: string;
  email: string;
}): Promise<void> {
  const pending = readPendingApplication();
  const email = (workosUser.email || pending?.email || '').toLowerCase().trim();
  if (!email) return;

  await apiRequest('/my/application', {
    method: 'POST',
    body: JSON.stringify({
      name: (pending?.name || email.split('@')[0]).trim(),
      email,
      phone: pending?.phone?.trim() || '',
      homeAddress: pending?.homeAddress?.trim() || '',
      fatherName: pending?.fatherName?.trim() || '',
      photo: pending?.photo || '',
      idType1: pending?.idType1 || null,
      idFile1: pending?.idFile1 || null,
      idType2: pending?.idType2 || null,
      idFile2: pending?.idFile2 || null,
    }),
  });

  clearPendingApplication();
}

export async function approveCloudTenant(
  id: string | number,
  roomNumber: string,
  rentAmount: number,
  _ownerId: string,
  rentFields?: { occupancy: 'bed' | 'whole_room'; uses_geyser: boolean; rent_override: number | null },
  depositMethod?: string
): Promise<void> {
  const room = roomNumber.trim();
  if (!room) throw new Error('Assign a room number before approving.');
  if (!Number.isFinite(rentAmount) || rentAmount <= 0) {
    throw new Error('Enter a valid monthly rent.');
  }

  await apiRequest(`/admin/applications/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ roomNumber: room, rentAmount, depositMethod, ...(rentFields || {}) }),
  });

  invalidateTables('tenants', 'rooms', 'applications');
}

export function buildApplicationFormLink(token?: string | null): string {
  const base = `${window.location.origin}/#/apply`;
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}

export async function ensureTenantApplicationLink(tenantId: string | number): Promise<string> {
  const res = await apiRequest<{ token: string }>(`/admin/tenants/${tenantId}/application-link`, {
    method: 'POST',
  });
  return buildApplicationFormLink(res.token);
}

export async function rejectCloudTenant(id: string | number): Promise<void> {
  await apiRequest(`/admin/applications/${id}/reject`, {
    method: 'POST',
  });
  invalidateTables('tenants', 'applications');
}
