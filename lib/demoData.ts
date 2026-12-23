const DEMO_PHOTO_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><rect width="320" height="320" fill="#E9E6FA"/><circle cx="160" cy="118" r="56" fill="#2E2468" opacity="0.85"/><path d="M56 290c14-56 54-88 104-88s90 32 104 88" fill="#2E2468" opacity="0.85"/></svg>'
  );

const DEMO_ID_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" rx="24" fill="#F8FAFC"/><rect x="24" y="24" width="592" height="52" rx="10" fill="#1E293B"/><text x="44" y="57" fill="#FFFFFF" font-family="sans-serif" font-size="22" font-weight="bold">SAMPLE RESIDENT ID PROOF</text><rect x="40" y="108" width="140" height="170" rx="12" fill="#E9E6FA"/><circle cx="110" cy="168" r="32" fill="#2E2468"/><path d="M56 264c10-34 30-52 54-52s44 18 54 52" fill="#2E2468"/><text x="208" y="148" fill="#0F172A" font-family="sans-serif" font-size="26" font-weight="bold">KESHAV SHARMA</text><text x="208" y="188" fill="#475569" font-family="sans-serif" font-size="18">Room 101 · Demo KYC Sample</text><text x="208" y="226" fill="#475569" font-family="sans-serif" font-size="18">ID Ref: XXXX-XXXX-4829</text></svg>'
  );

export const getDemoTableData = (tableName: string): any[] =>
  tableName === 'tenants'
    ? [...sampleRows('tenants'), ...Array.from({ length: 30 }, (_, i) => ({ ...sampleRows('tenants')[0], id: 300 + i, name: `Sample Tenant ${i + 1}`, roomNumber: String(105 + i) }))].map((t) => ({ ...t, status: t.id === 106 ? 'Notice Period' : t.status, kyc_pending: t.id !== 105 && t.status !== 'Left' }))
    : sampleRows(tableName);

const sampleRows = (tableName: string): any[] => {
  switch (tableName) {
    case 'rooms':
      return [
        { id: 1, number: '101', type: 'Double', status: 'Occupied', price: 8800, floor: 1, capacity: 2, current_occupancy: 2 },
        { id: 2, number: '102', type: 'Triple', status: 'Available', price: 3500, floor: 1, capacity: 3, current_occupancy: 2 },
        { id: 3, number: '103', type: 'Double', status: 'Occupied', price: 4500, floor: 1, capacity: 2, current_occupancy: 2 },
        { id: 4, number: '104', type: 'Double', status: 'Occupied', price: 8300, floor: 1, capacity: 2, current_occupancy: 2 },
        { id: 5, number: '138', type: 'Double', status: 'Available', price: 4500, floor: 1, capacity: 2, current_occupancy: 1 },
        { id: 6, number: '139', type: 'Double', status: 'Available', price: 4500, floor: 1, capacity: 2, current_occupancy: 0 },
      ];
    case 'tenants':
      return [
        {
          id: 101,
          name: 'Keshav Sharma',
          roomNumber: '101',
          rentAmount: 8800,
          rentStatus: 'Pending',
          status: 'Active',
          phone: '9453388523',
          email: 'keshav@demo.pg',
          joinDate: '2026-09-01',
        },
        {
          id: 102,
          name: 'Naitik Verma',
          roomNumber: '102',
          rentAmount: 3500,
          rentStatus: 'Pending',
          status: 'Active',
          phone: '7052014370',
          email: 'naitik@demo.pg',
          joinDate: '2026-09-01',
        },
        {
          id: 103,
          name: 'Gaurav Singh',
          roomNumber: '102',
          rentAmount: 3500,
          rentStatus: 'Pending',
          status: 'Left',
          left_date: '2026-10-31',
          phone: '7460067917',
          email: 'gaurav@demo.pg',
          joinDate: '2026-09-01',
        },
        {
          id: 104,
          name: 'Ayan Khan',
          roomNumber: '102',
          rentAmount: 3500,
          rentStatus: 'Pending',
          status: 'Active',
          phone: '7275106853',
          email: 'ayan@demo.pg',
          followup_label: '10th Dec',
          notes: 'At home due to family illness; returning 10th Dec.',
          joinDate: '2026-09-01',
        },
        {
          id: 105,
          name: 'Pragyan Das',
          roomNumber: '104',
          rentAmount: 8300,
          rentStatus: 'Paid',
          status: 'Active',
          phone: '7008128814',
          email: 'pragyan@demo.pg',
          joinDate: '2026-09-01',
        },
        {
          id: 106,
          name: 'Pavitra Patel',
          roomNumber: '138',
          rentAmount: 4500,
          rentStatus: 'Pending',
          status: 'Active',
          phone: '9876543210',
          email: 'pavitra@demo.pg',
          joinDate: '2026-09-01',
        },
      ];
    case 'payments':
      return [
        { id: 1, tenantId: 105, tenantName: 'Pragyan Das', room_number: '104', billing_month: '2026-12', amount: 8300, date: '2026-12-05', type: 'Rent', method: 'UPI (YES BANK)' },
        { id: 2, tenantId: 102, tenantName: 'Naitik Verma', room_number: '102', billing_month: '2026-11', amount: 3500, date: '2026-11-21', type: 'Rent', method: 'Cash' },
        { id: 3, tenantId: 101, tenantName: 'Keshav Sharma', room_number: '101', billing_month: '2026-11', amount: 8800, date: '2026-11-25', type: 'Rent', method: 'Cash' },
        { id: 4, tenantId: 101, tenantName: 'Keshav Sharma', room_number: '101', billing_month: '2026-10', amount: 8500, date: '2026-10-25', type: 'Rent', method: 'Cash' },
        { id: 5, tenantId: 101, tenantName: 'Keshav Sharma', room_number: '101', billing_month: '2026-09', amount: 8500, date: '2026-09-26', type: 'Rent', method: 'Cash' },
        { id: 6, tenantId: 103, tenantName: 'Gaurav Singh', room_number: '102', billing_month: '2026-10', amount: 3000, date: '2026-10-03', type: 'Rent', method: 'Cash', notes: '500 Bal.' },
        { id: 7, tenantId: 104, tenantName: 'Ayan Khan', room_number: '102', billing_month: '2026-09', amount: 4000, date: '2026-10-10', type: 'Rent', method: 'Cash', notes: '500 Bal.' },
        { id: 8, tenantId: 104, tenantName: 'Ayan Khan', room_number: '102', billing_month: '2026-10', amount: 3500, date: '2026-10-25', type: 'Rent', method: 'Cash' },
      ];
    case 'room_history':
      return [
        { id: 1, room_number: '101', tenant_id: 101, tenant_name: 'Keshav Sharma', billing_month: '2026-09', event_type: 'Stay', monthly_rent: 8500 },
        { id: 2, room_number: '101', tenant_id: 101, tenant_name: 'Keshav Sharma', billing_month: '2026-10', event_type: 'Stay', monthly_rent: 8500 },
        { id: 3, room_number: '101', tenant_id: 101, tenant_name: 'Keshav Sharma', billing_month: '2026-11', event_type: 'Stay', monthly_rent: 8800 },
        { id: 4, room_number: '101', tenant_id: 101, tenant_name: 'Keshav Sharma', billing_month: '2026-12', event_type: 'Stay', monthly_rent: 8800 },
        { id: 5, room_number: '102', tenant_id: 102, tenant_name: 'Naitik Verma', billing_month: '2026-11', event_type: 'Stay', monthly_rent: 3500 },
        { id: 6, room_number: '102', tenant_id: 102, tenant_name: 'Naitik Verma', billing_month: '2026-12', event_type: 'Stay', monthly_rent: 3500 },
        { id: 7, room_number: '102', tenant_id: 103, tenant_name: 'Gaurav Singh', billing_month: '2026-10', event_type: 'Moved Out', monthly_rent: 3500 },
        { id: 8, room_number: '102', tenant_id: 104, tenant_name: 'Ayan Khan', billing_month: '2026-09', event_type: 'Stay', monthly_rent: 4500 },
        { id: 9, room_number: '102', tenant_id: 104, tenant_name: 'Ayan Khan', billing_month: '2026-10', event_type: 'Stay', monthly_rent: 3500 },
        { id: 10, room_number: '102', tenant_id: 104, tenant_name: 'Ayan Khan', billing_month: '2026-11', event_type: 'Stay', monthly_rent: 3500 },
        { id: 11, room_number: '102', tenant_id: 104, tenant_name: 'Ayan Khan', billing_month: '2026-12', event_type: 'Stay', monthly_rent: 3500 },
        { id: 12, room_number: '104', tenant_id: 105, tenant_name: 'Pragyan Das', billing_month: '2026-12', event_type: 'Stay', monthly_rent: 8300 },
        { id: 13, room_number: '138', tenant_id: 106, tenant_name: 'Pavitra Patel', billing_month: '2026-12', event_type: 'Stay', monthly_rent: 4500 },
      ];
    case 'applications':
      return [
        {
          id: 201,
          name: 'Keshav Sharma',
          roomNumber: '101',
          rentAmount: 8800,
          status: 'Active',
          application_status: 'pending',
          application_submitted_at: '2026-12-05T10:30:00Z',
          phone: '9453388523',
          email: 'keshav@demo.pg',
          father_name: 'Ramesh Sharma',
          home_address: 'Sector 14, Gurugram',
          photo: DEMO_PHOTO_SVG,
          id_type_1: 'Aadhaar Card',
          id_file_1: DEMO_ID_SVG,
          id_type_2: 'College / Work ID',
          id_file_2: DEMO_ID_SVG,
        },
        {
          id: 202,
          name: 'Ayan Khan',
          roomNumber: '102',
          rentAmount: 3500,
          status: 'Active',
          application_status: 'approved',
          application_submitted_at: '2026-11-18T14:20:00Z',
          phone: '7275106853',
          email: 'ayan@demo.pg',
          father_name: 'Salim Khan',
          home_address: 'Lucknow, UP',
          photo: DEMO_PHOTO_SVG,
          id_type_1: 'Aadhaar Card',
          id_file_1: DEMO_ID_SVG,
        },
      ];
    default:
      return [];
  }
};
