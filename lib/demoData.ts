const DEMO_PHOTO_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><rect width="320" height="320" fill="#E9E6FA"/><circle cx="160" cy="118" r="56" fill="#2E2468" opacity="0.85"/><path d="M56 290c14-56 54-88 104-88s90 32 104 88" fill="#2E2468" opacity="0.85"/></svg>'
  );

const DEMO_ID_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" rx="24" fill="#F8FAFC"/><rect x="24" y="24" width="592" height="52" rx="10" fill="#1E293B"/><text x="44" y="57" fill="#FFFFFF" font-family="sans-serif" font-size="22" font-weight="bold">SAMPLE RESIDENT ID PROOF</text><rect x="40" y="108" width="140" height="170" rx="12" fill="#E9E6FA"/><circle cx="110" cy="168" r="32" fill="#2E2468"/><path d="M56 264c10-34 30-52 54-52s44 18 54 52" fill="#2E2468"/><text x="208" y="148" fill="#0F172A" font-family="sans-serif" font-size="26" font-weight="bold">ASHA SAMPLE</text><text x="208" y="188" fill="#475569" font-family="sans-serif" font-size="18">Room 201 · Demo KYC Sample</text><text x="208" y="226" fill="#475569" font-family="sans-serif" font-size="18">ID Ref: XXXX-XXXX-0000</text></svg>'
  );

// Invented records for demo mode. Sample mobiles start with 1, so the call and WhatsApp buttons reach no one.
const SAMPLE_JOIN_DATE = '2026-09-10';

const room = (id: number, number: string, type: string, status: string, price: number, capacity: number, current_occupancy: number) =>
  ({ id, number, type, status, price, floor: 2, capacity, current_occupancy });

const pay = (id: number, tenantId: number, tenantName: string, room_number: string, billing_month: string, amount: number, date: string, method: string, notes?: string) =>
  ({ id, tenantId, tenantName, room_number, billing_month, amount, date, type: 'Rent', method, ...(notes ? { notes } : {}) });

const stay = (id: number, tenant_id: number, tenant_name: string, room_number: string, billing_month: string, monthly_rent: number, event_type = 'Stay') =>
  ({ id, room_number, tenant_id, tenant_name, billing_month, event_type, monthly_rent });

export const getDemoTableData = (tableName: string): any[] => {
  switch (tableName) {
    case 'rooms':
      return [
        room(1, '201', 'Double', 'Occupied', 9000, 2, 2),
        room(2, '202', 'Triple', 'Available', 4000, 3, 2),
        room(3, '203', 'Double', 'Occupied', 5000, 2, 2),
        room(4, '204', 'Double', 'Occupied', 9000, 2, 2),
        room(5, '205', 'Double', 'Available', 5000, 2, 1),
        room(6, '206', 'Double', 'Available', 5000, 2, 0),
      ];
    case 'tenants':
      return [
        {
          id: 101,
          name: 'Asha Sample',
          roomNumber: '201',
          rentAmount: 9000,
          rentStatus: 'Pending',
          status: 'Active',
          phone: '1000000001',
          email: 'asha@demo.pg',
          joinDate: SAMPLE_JOIN_DATE,
        },
        {
          id: 102,
          name: 'Bharat Sample',
          roomNumber: '202',
          rentAmount: 4000,
          rentStatus: 'Pending',
          status: 'Active',
          phone: '1000000002',
          email: 'bharat@demo.pg',
          joinDate: SAMPLE_JOIN_DATE,
        },
        {
          id: 103,
          name: 'Chitra Sample',
          roomNumber: '202',
          rentAmount: 4000,
          rentStatus: 'Pending',
          status: 'Left',
          left_date: '2026-10-31',
          phone: '1000000003',
          email: 'chitra@demo.pg',
          joinDate: SAMPLE_JOIN_DATE,
        },
        {
          id: 104,
          name: 'Farhan Sample',
          roomNumber: '202',
          rentAmount: 4000,
          rentStatus: 'Pending',
          status: 'Active',
          followup_label: '28th Dec',
          notes: 'Sample note: will pay on 28th Dec.',
          phone: '1000000004',
          email: 'farhan@demo.pg',
          joinDate: SAMPLE_JOIN_DATE,
        },
        {
          id: 105,
          name: 'Esha Sample',
          roomNumber: '204',
          rentAmount: 9000,
          rentStatus: 'Paid',
          status: 'Active',
          phone: '1000000005',
          email: 'esha@demo.pg',
          joinDate: SAMPLE_JOIN_DATE,
        },
        {
          id: 106,
          name: 'Gopal Sample',
          roomNumber: '205',
          rentAmount: 5000,
          rentStatus: 'Pending',
          status: 'Active',
          phone: '1000000006',
          email: 'gopal@demo.pg',
          joinDate: SAMPLE_JOIN_DATE,
        },
      ];
    case 'payments':
      return [
        pay(1, 105, 'Esha Sample', '204', '2026-12', 9000, '2026-12-12', 'UPI'),
        pay(2, 102, 'Bharat Sample', '202', '2026-11', 4000, '2026-11-14', 'Cash'),
        pay(3, 101, 'Asha Sample', '201', '2026-11', 9000, '2026-11-15', 'Cash'),
        pay(4, 101, 'Asha Sample', '201', '2026-10', 9000, '2026-10-13', 'UPI'),
        pay(5, 101, 'Asha Sample', '201', '2026-09', 9000, '2026-09-12', 'Cash'),
        pay(6, 103, 'Chitra Sample', '202', '2026-10', 3200, '2026-10-14', 'Cash', '800 balance'),
        pay(7, 104, 'Farhan Sample', '202', '2026-09', 4000, '2026-09-16', 'UPI'),
        pay(8, 104, 'Farhan Sample', '202', '2026-10', 4000, '2026-10-15', 'Cash'),
      ];
    case 'room_history':
      return [
        stay(1, 101, 'Asha Sample', '201', '2026-09', 9000),
        stay(2, 101, 'Asha Sample', '201', '2026-10', 9000),
        stay(3, 101, 'Asha Sample', '201', '2026-11', 9000),
        stay(4, 101, 'Asha Sample', '201', '2026-12', 9000),
        stay(5, 102, 'Bharat Sample', '202', '2026-11', 4000),
        stay(6, 102, 'Bharat Sample', '202', '2026-12', 4000),
        stay(7, 103, 'Chitra Sample', '202', '2026-10', 4000, 'Moved Out'),
        stay(8, 104, 'Farhan Sample', '202', '2026-09', 4000),
        stay(9, 104, 'Farhan Sample', '202', '2026-10', 4000),
        stay(10, 104, 'Farhan Sample', '202', '2026-11', 4000),
        stay(11, 104, 'Farhan Sample', '202', '2026-12', 4000),
        stay(12, 105, 'Esha Sample', '204', '2026-12', 9000),
        stay(13, 106, 'Gopal Sample', '205', '2026-12', 5000),
      ];
    case 'applications':
      return [
        {
          id: 201,
          name: 'Asha Sample',
          roomNumber: '201',
          rentAmount: 9000,
          status: 'Active',
          application_status: 'pending',
          application_submitted_at: '2026-12-12T10:30:00Z',
          phone: '1000000001',
          email: 'asha@demo.pg',
          father_name: 'Sample Parent',
          home_address: 'Sample address, Gurugram',
          photo: DEMO_PHOTO_SVG,
          id_type_1: 'Aadhaar Card',
          id_file_1: DEMO_ID_SVG,
          id_type_2: 'College / Work ID',
          id_file_2: DEMO_ID_SVG,
        },
        {
          id: 202,
          name: 'Farhan Sample',
          roomNumber: '202',
          rentAmount: 4000,
          status: 'Active',
          application_status: 'approved',
          application_submitted_at: '2026-11-18T14:20:00Z',
          phone: '1000000004',
          email: 'farhan@demo.pg',
          father_name: 'Sample Parent',
          home_address: 'Sample address, Lucknow',
          photo: DEMO_PHOTO_SVG,
          id_type_1: 'Aadhaar Card',
          id_file_1: DEMO_ID_SVG,
        },
      ];
    default:
      return [];
  }
};
