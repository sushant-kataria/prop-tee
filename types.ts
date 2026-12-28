export enum RoomType {
  SINGLE = 'Single',
  DOUBLE = 'Double',
  TRIPLE = 'Triple'
}

export enum RoomStatus {
  AVAILABLE = 'Available',
  OCCUPIED = 'Occupied',
  MAINTENANCE = 'Maintenance'
}

export interface Tenant {
  deposit_amount?: number;
  deposit_received_at?: string | null;
  deposit_method?: string | null;
  deposit_refunded_at?: string | null;
  deposit_refund_method?: string | null;
  id?: string | number;
  owner_id?: string; // Add this
  name: string;
  email: string;
  phone: string;
  roomNumber: string;
  rentAmount: number;
  rentStatus: 'Paid' | 'Pending' | 'Overdue';
  moveInDate?: string;
  joinDate?: string; // Add this - your DB uses this field name
  left_date?: string | null;
  status: 'Active' | 'Notice Period' | 'Left';
  address?: string;
  home_address?: string | null;
  father_name?: string | null;
  emergency_name?: string | null;
  emergency_phone?: string | null;
  office_name?: string | null;
  office_address?: string | null;
  photo?: string | null;
  id_type_1?: string | null;
  id_file_1?: string | null;
  id_type_2?: string | null;
  id_file_2?: string | null;
  has_photo?: boolean;
  has_id_file_1?: boolean;
  has_id_file_2?: boolean;
  notes?: string | null;
  followup_date?: string | null;
  followup_label?: string | null;
  /** 'whole_room' when one tenant takes a whole double room. */
  occupancy?: 'bed' | 'whole_room' | null;
  uses_geyser?: boolean | null;
  /** Custom monthly rent; when set it is used instead of the rates. */
  rent_override?: number | null;
  auth_user_id?: string;
  workos_user_id?: string | null;
  application_status?: 'pending' | 'approved' | 'rejected' | null;
  application_token?: string | null;
  application_submitted_at?: string | null;
  /** Only sent to the caretaker login: living here, KYC form not filled. */
  kyc_pending?: boolean;
  created_at?: string; // Add this
}


export interface Room {
  id?: string | number;
  number: string;
  type: RoomType;
  status: RoomStatus;
  price: number;
  floor: number;
  capacity: number;
  currentOccupancy?: number; // Made optional
  current_occupancy?: number; // Alternative naming
}

export interface Payment {
  id?: string | number;
  tenantId: string | number;
  tenantName: string;
  room_number?: string | null;
  billing_month?: string | null;
  amount: number;
  date: string;
  type: 'Rent' | 'Security Deposit' | 'Bill' | 'Other';
  method: string;
  notes?: string | null;
  followup_date?: string | null;
  followup_label?: string | null;
}

export type PaymentClaimStatus = 'pending' | 'approved' | 'rejected';

/** A tenant's "I've paid" report, waiting for (or after) the owner's check. */
export interface PaymentClaim {
  id: number;
  tenant_id: number;
  tenant_name?: string | null;
  room_number?: string | null;
  amount: number;
  billing_month: string;
  method: string;
  utr?: string | null;
  screenshot_path?: string | null;
  status: PaymentClaimStatus;
  reject_reason?: string | null;
  payment_id?: number | null;
  created_at: string;
  reviewed_at?: string | null;
}

export interface RoomHistoryEntry {
  id?: string | number;
  room_number: string;
  tenant_id?: number | null;
  tenant_name: string;
  tenant_phone?: string | null;
  billing_month?: string | null;
  event_type: string;
  from_room?: string | null;
  to_room?: string | null;
  monthly_rent?: number | null;
  custom_rent_reason?: string | null;
  next_cycle_start?: string | null;
  waived_rent?: number | null;
  waiver_reason?: string | null;
  notes?: string | null;
  followup_date?: string | null;
  followup_label?: string | null;
  created_at?: string;
}

export interface Expense {
  id?: string | number;
  title: string;
  amount: number;
  category: 'Maintenance' | 'Utilities' | 'Staff' | 'Supplies' | 'Other';
  date: string;
  description?: string;
  receipt?: string;
}

export interface Complaint {
  id?: string | number;
  tenantId: string | number;
  title: string;
  description: string;
  status: 'Pending' | 'In Progress' | 'Resolved';
  priority: 'Low' | 'Medium' | 'High';
  created_at?: string;
  tenantName?: string; // Add this optional property
}


export interface SettingsData {
  id?: string | number;
  pgName: string;
  address: string;
  defaultRentDay: number;
  managerName: string;
  managerPhone: string;
  managerEmail?: string;
  totalRooms?: number;
  defaultRent?: number;
  rate_single?: number;
  rate_double_bed?: number;
  rate_double_whole?: number;
  rate_triple_bed?: number;
  geyser_charge?: number;
}

// Alias for Settings
export interface Settings extends SettingsData {}

export interface MonthlyStat {
  name: string;
  revenue: number;
  expenses: number;
}

export interface DashboardStats {
  totalTenants: number;
  occupancyRate: number;
  totalRevenue: number;
  pendingDues: number;
}

export interface Invitation {
  id?: number;
  tenant_id: number;
  tenant_email: string;
  tenant_name: string;
  token: string;
  is_accepted: boolean;
  created_at?: string;
  expires_at?: string;
  accepted_at?: string;
}

// User Role Type
export type UserRole = 'owner' | 'tenant' | 'caretaker';
