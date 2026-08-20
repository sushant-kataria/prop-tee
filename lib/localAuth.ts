import { Complaint, Expense, Payment, Room, RoomStatus, RoomType, Tenant } from '../types';

export type IdDocType = 'aadhaar' | 'driving_license' | 'voter_id';

export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface TenantRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  photo: string;
  idType1: IdDocType;
  idFile1: string;
  idType2: IdDocType;
  idFile2: string;
  homeAddress: string;
  emergencyName: string;
  emergencyPhone: string;
  officeName: string;
  officeAddress: string;
  createdAt: string;
  status: ApplicationStatus;
  roomNumber?: string;
  rentAmount?: number;
  rentStatus?: 'Paid' | 'Pending' | 'Overdue';
  approvedAt?: string;
  rejectedAt?: string;
}

const TENANTS_KEY = 'pg_tenant_registry';

export const ID_LABELS: Record<IdDocType, string> = {
  aadhaar: 'Aadhaar card',
  driving_license: 'Driving licence',
  voter_id: 'Voter ID',
};

export async function hashPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(password);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function fileToDataUrl(file: File, maxEdge = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function listTenants(): TenantRecord[] {
  try {
    const raw = JSON.parse(localStorage.getItem(TENANTS_KEY) || '[]') as TenantRecord[];
    return raw.map((t) => ({
      ...t,
      status: t.status || 'pending',
    }));
  } catch {
    return [];
  }
}

export function listPendingApplications(): TenantRecord[] {
  return listTenants()
    .filter((t) => t.status === 'pending')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getTenantByEmail(email: string): TenantRecord | undefined {
  return listTenants().find((t) => t.email === email.toLowerCase().trim());
}

export function saveTenants(tenants: TenantRecord[]) {
  localStorage.setItem(TENANTS_KEY, JSON.stringify(tenants));
}

export async function registerTenant(
  input: Omit<TenantRecord, 'id' | 'createdAt' | 'passwordHash' | 'status' | 'roomNumber' | 'rentAmount' | 'rentStatus' | 'approvedAt' | 'rejectedAt'> & { password: string }
): Promise<TenantRecord> {
  const tenants = listTenants();
  const email = input.email.toLowerCase().trim();
  if (tenants.some((t) => t.email === email)) {
    throw new Error('An account with this email already exists. Log in instead.');
  }
  const { password, ...profile } = input;
  const record: TenantRecord = {
    ...profile,
    email,
    id: crypto.randomUUID(),
    passwordHash: await hashPassword(password),
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
  tenants.push(record);
  saveTenants(tenants);
  return record;
}

export async function loginTenant(email: string, password: string): Promise<TenantRecord> {
  const tenants = listTenants();
  const found = tenants.find((t) => t.email === email.toLowerCase().trim());
  if (!found) throw new Error('No tenant account found for this email.');
  const hash = await hashPassword(password);
  if (hash !== found.passwordHash) throw new Error('Incorrect password.');
  if (found.status === 'pending') {
    throw new Error('Your application is with the admin. You will get access after a room is assigned.');
  }
  if (found.status === 'rejected') {
    throw new Error('This application was not approved. Contact the property office.');
  }
  return found;
}

export function approveTenant(id: string, roomNumber: string, rentAmount: number): TenantRecord {
  const tenants = listTenants();
  const index = tenants.findIndex((t) => t.id === id);
  if (index < 0) throw new Error('Application not found.');
  const room = roomNumber.trim();
  if (!room) throw new Error('Assign a room number before approving.');
  if (!Number.isFinite(rentAmount) || rentAmount <= 0) {
    throw new Error('Enter a valid monthly rent.');
  }
  tenants[index] = {
    ...tenants[index],
    status: 'approved',
    roomNumber: room,
    rentAmount,
    rentStatus: tenants[index].rentStatus || 'Pending',
    approvedAt: new Date().toISOString(),
  };
  saveTenants(tenants);
  upsertLocalRoom(room, true);
  return tenants[index];
}

export function updateTenantRentStatus(id: string, rentStatus: 'Paid' | 'Pending' | 'Overdue'): TenantRecord {
  const tenants = listTenants();
  const index = tenants.findIndex((t) => t.id === id);
  if (index < 0) throw new Error('Tenant not found.');
  tenants[index] = { ...tenants[index], rentStatus };
  saveTenants(tenants);
  return tenants[index];
}

export function deleteLocalTenant(id: string): TenantRecord | undefined {
  const tenants = listTenants();
  const found = tenants.find((t) => t.id === id);
  saveTenants(tenants.filter((t) => t.id !== id));
  if (found?.roomNumber) {
    const stillOccupied = listTenants().some(
      (t) => t.id !== id && t.status === 'approved' && t.roomNumber === found.roomNumber
    );
    if (!stillOccupied) upsertLocalRoom(found.roomNumber, false);
  }
  return found;
}

export function rejectTenant(id: string): TenantRecord {
  const tenants = listTenants();
  const index = tenants.findIndex((t) => t.id === id);
  if (index < 0) throw new Error('Application not found.');
  tenants[index] = {
    ...tenants[index],
    status: 'rejected',
    rejectedAt: new Date().toISOString(),
  };
  saveTenants(tenants);
  return tenants[index];
}

export const LOCAL_ADMIN_EMAIL = 'admin@ashirwadpg.com';
export const LOCAL_ADMIN_PASSWORD = 'ashirwad2025';

export function isLocalAuth(): boolean {
  return typeof window !== 'undefined' && localStorage.getItem('pg_local_auth') === 'true';
}

export function getCurrentLocalTenant(): TenantRecord | undefined {
  const email = localStorage.getItem('pg_user_email') || '';
  return getTenantByEmail(email);
}

export function toAppTenant(record: TenantRecord): Tenant {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    phone: record.phone,
    roomNumber: record.roomNumber || '',
    rentAmount: record.rentAmount || 0,
    rentStatus: record.rentStatus || 'Pending',
    status: record.status === 'approved' ? 'Active' : record.status === 'rejected' ? 'Left' : 'Notice Period',
    address: record.homeAddress,
    joinDate: record.approvedAt || record.createdAt,
  };
}

export function listApprovedAppTenants(): Tenant[] {
  return listTenants()
    .filter((t) => t.status === 'approved')
    .map(toAppTenant);
}

const PAYMENTS_KEY = 'pg_local_payments';
const COMPLAINTS_KEY = 'pg_local_complaints';
const ROOMS_KEY = 'pg_local_rooms';
const EXPENSES_KEY = 'pg_local_expenses';

export function listLocalExpenses(): Expense[] {
  try {
    return JSON.parse(localStorage.getItem(EXPENSES_KEY) || '[]');
  } catch {
    return [];
  }
}

export function addLocalExpense(expense: Expense) {
  const all = listLocalExpenses();
  all.unshift(expense);
  localStorage.setItem(EXPENSES_KEY, JSON.stringify(all));
}

export function deleteLocalExpense(id: string | number) {
  localStorage.setItem(
    EXPENSES_KEY,
    JSON.stringify(listLocalExpenses().filter((e) => String(e.id) !== String(id)))
  );
}

export function listLocalPayments(tenantId?: string): Payment[] {
  try {
    const all = JSON.parse(localStorage.getItem(PAYMENTS_KEY) || '[]');
    return tenantId ? all.filter((p: { tenantId: string }) => String(p.tenantId) === String(tenantId)) : all;
  } catch {
    return [];
  }
}

export function addLocalPayment(payment: Payment) {
  const all = listLocalPayments();
  all.unshift(payment);
  localStorage.setItem(PAYMENTS_KEY, JSON.stringify(all));
}

export function deleteLocalPayment(id: string | number) {
  const next = listLocalPayments().filter((p) => String(p.id) !== String(id));
  localStorage.setItem(PAYMENTS_KEY, JSON.stringify(next));
}

export function listLocalComplaints(tenantId?: string): Complaint[] {
  try {
    const all = JSON.parse(localStorage.getItem(COMPLAINTS_KEY) || '[]');
    return tenantId ? all.filter((c: { tenantId: string | number }) => String(c.tenantId) === String(tenantId)) : all;
  } catch {
    return [];
  }
}

export function addLocalComplaint(complaint: Complaint) {
  const all = listLocalComplaints();
  all.unshift(complaint);
  localStorage.setItem(COMPLAINTS_KEY, JSON.stringify(all));
}

export function updateLocalComplaint(id: string | number, patch: Partial<Complaint>) {
  const all = listLocalComplaints();
  const next = all.map((c) => (String(c.id) === String(id) ? { ...c, ...patch } : c));
  localStorage.setItem(COMPLAINTS_KEY, JSON.stringify(next));
}

export function deleteLocalComplaint(id: string | number) {
  const next = listLocalComplaints().filter((c) => String(c.id) !== String(id));
  localStorage.setItem(COMPLAINTS_KEY, JSON.stringify(next));
}

export function listLocalRooms(): Room[] {
  try {
    return JSON.parse(localStorage.getItem(ROOMS_KEY) || '[]');
  } catch {
    return [];
  }
}

export function upsertLocalRoom(number: string, occupied: boolean) {
  const rooms = listLocalRooms();
  const index = rooms.findIndex((r) => r.number === number);
  if (index >= 0) {
    rooms[index] = {
      ...rooms[index],
      status: occupied ? RoomStatus.OCCUPIED : RoomStatus.AVAILABLE,
      currentOccupancy: occupied ? Math.max(1, rooms[index].currentOccupancy || 1) : 0,
    };
  } else {
    rooms.push({
      id: Date.now(),
      number,
      type: RoomType.SINGLE,
      status: occupied ? RoomStatus.OCCUPIED : RoomStatus.AVAILABLE,
      price: 0,
      floor: 1,
      capacity: 1,
      currentOccupancy: occupied ? 1 : 0,
    });
  }
  localStorage.setItem(ROOMS_KEY, JSON.stringify(rooms));
}

export function ensureSkipTenant(): TenantRecord {
  const email = 'dev.tenant@ashirwadpg.com';
  const existing = getTenantByEmail(email);
  if (existing) {
    if (existing.status !== 'approved') {
      return approveTenant(existing.id, existing.roomNumber || '101', existing.rentAmount || 6500);
    }
    return existing;
  }
  const record: TenantRecord = {
    id: crypto.randomUUID(),
    name: 'Dev Tenant',
    email,
    phone: '9999999999',
    passwordHash: 'skip',
    photo: '',
    idType1: 'aadhaar',
    idFile1: '',
    idType2: 'driving_license',
    idFile2: '',
    homeAddress: 'Local test address',
    emergencyName: 'Emergency',
    emergencyPhone: '8888888888',
    officeName: 'Test Office',
    officeAddress: 'Gurugram',
    createdAt: new Date().toISOString(),
    status: 'approved',
    roomNumber: '101',
    rentAmount: 6500,
    approvedAt: new Date().toISOString(),
  };
  const tenants = listTenants();
  tenants.push(record);
  saveTenants(tenants);
  upsertLocalRoom('101', true);
  return record;
}

export function loginAdmin(email: string, password: string): boolean {
  return (
    email.toLowerCase().trim() === LOCAL_ADMIN_EMAIL &&
    password === LOCAL_ADMIN_PASSWORD
  );
}
