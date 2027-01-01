'use client';

export interface PropertySummary {
  id: string;
  name: string;
  code?: string;
  address?: string;
  phone?: string;
  email?: string;
  currency: string;
  timezone: string;
  defaultTaxRate: number;
  serviceChargeRate: number;
}

export interface RoomTypeInfo {
  id: string;
  name: string;
  code?: string;
  basePricePerNight: number;
  hourlyRate?: number | null;
}

export interface FrontDeskRoom {
  id: string;
  roomNumber: string;
  floor: number;
  roomTypeId: string;
  status: string;
  cleanlinessStatus: string;
  notes?: string;
  roomType?: RoomTypeInfo;
}

export interface FrontDeskGuest {
  id: string;
  fullName: string;
  email?: string;
  phone?: string;
  homeAddress?: string;
  passportOrId?: string;
  nationality?: string;
  vipLevel?: string;
}

export interface FolioSummary {
  id: string;
  folioNumber: string;
  status: 'OPEN' | 'SETTLED' | string;
  totalCharges: number;
  totalPayments: number;
  balanceDue: number;
}

export interface ReservationRoomRecord {
  id: string;
  reservationId: string;
  roomTypeId: string;
  roomId?: string | null;
  status: string;
  nightlyRate: number;
  totalAmount: number;
  adultsCount?: number;
  childrenCount?: number;
  checkedInAt?: string | null;
  checkedOutAt?: string | null;
  notes?: string | null;
  roomType?: RoomTypeInfo;
  room?: FrontDeskRoom | null;
}

export interface FrontDeskReservation {
  id: string;
  reservationNumber: string;
  guestId: string;
  roomTypeId: string;
  roomId?: string;
  checkInDate: string;
  checkOutDate: string;
  stayType?: 'OVERNIGHT' | 'SHORT_STAY' | string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  durationHours?: number | null;
  nightsCount: number;
  adultsCount: number;
  childrenCount: number;
  nightlyRate: number;
  totalAmount: number;
  depositPaid: number;
  depositPaymentMethod?: string | null;
  status: string;
  source: string;
  specialRequests?: string;
  additionalGuestIds?: { idNumber: string; guestName?: string }[] | null;
  hasCommission?: boolean;
  commissionAmount?: number;
  commissionStatus?: 'NONE' | 'PENDING' | 'PAID' | string;
  commissionPaidAt?: string | null;
  commissionNotes?: string | null;
  guest?: FrontDeskGuest;
  roomType?: RoomTypeInfo;
  room?: FrontDeskRoom;
  reservationRooms?: ReservationRoomRecord[];
  folio?: FolioSummary | null;
}

export interface FrontDeskKpis {
  totalRooms?: number;
  occupiedRooms?: number;
  occupancyRate?: number;
  availableReadyRooms?: number;
  dirtyRooms?: number;
  arrivalsToday?: number;
  overdueArrivals?: number;
  departuresToday?: number;
  overdueDepartures?: number;
  inHouseReservations?: number;
  inHouseGuestsCount?: number;
  openFoliosCount?: number;
  openGuestLedgerBalance?: number;
  todayChargesTotal?: number;
  todayPaymentsTotal?: number;
}

export interface FrontDeskOverview {
  todayDate: string;
  property: PropertySummary | null;
  kpis: FrontDeskKpis;
  reservations: FrontDeskReservation[];
  rooms: FrontDeskRoom[];
}

export interface FolioItemRecord {
  id: string;
  folioId: string;
  chargeType: string;
  description: string;
  amount: number;
  referenceId?: string;
  postedAt: string;
}

export interface FolioPaymentRecord {
  id: string;
  folioId: string;
  paymentMethod: string;
  amount: number;
  receiptNumber?: string;
  paidAt: string;
}

export interface FolioAuditEntry {
  id: string;
  action: string;
  details?: string;
  actorName: string;
  createdAt: string;
}

export interface GuestFolioDetail {
  id: string;
  reservationId: string;
  folioNumber?: string;
  status: string;
  totalCharges: number;
  totalPayments: number;
  balanceDue: number;
  guest?: FrontDeskGuest;
  room?: FrontDeskRoom;
  reservation?: FrontDeskReservation;
  items?: FolioItemRecord[];
  payments?: FolioPaymentRecord[];
  voidedItemIds?: string[];
  property?: PropertySummary | null;
  auditTrail?: FolioAuditEntry[];
}

export interface DailySheetSummary {
  totalRooms?: number;
  occupiedRooms?: number;
  availableReadyRooms?: number;
  reservedRooms?: number;
  dirtyRooms?: number;
  inCleaningRooms?: number;
  maintenanceRooms?: number;
  occupancyRate?: number;
  expectedArrivalsCount?: number;
  pendingArrivalsCount?: number;
  checkedInTodayCount?: number;
  overdueArrivalsCount?: number;
  expectedDeparturesCount?: number;
  pendingDeparturesCount?: number;
  checkedOutTodayCount?: number;
  inHouseRoomsCount?: number;
  inHouseAdults?: number;
  inHouseChildren?: number;
  noShowCount?: number;
  cancelledCount?: number;
  adr?: number;
  revPar?: number;
  lodgingAndTaxPostedToday?: number;
  posChargesPostedToday?: number;
  inRoomExtrasPostedToday?: number;
  discountsAndVoidsToday?: number;
  totalChargesPostedToday?: number;
  totalPaymentsToday?: number;
  totalRefundsToday?: number;
  netCollectionsToday?: number;
  openGuestLedgerBalance?: number;
}

export interface DailySheetArrival {
  reservationId: string;
  reservationNumber: string;
  guestName: string;
  phone: string;
  nationality: string;
  passportOrId: string;
  vipLevel: string;
  roomType: string;
  roomNumber: string;
  nightsCount: number;
  adultsCount: number;
  childrenCount: number;
  nightlyRate: number;
  totalAmount: number;
  depositPaid: number;
  balanceDue: number;
  source: string;
  status: string;
  specialRequests: string;
}

export interface DailySheetDeparture {
  reservationId: string;
  reservationNumber: string;
  folioNumber: string;
  guestName: string;
  phone: string;
  roomNumber: string;
  roomType: string;
  checkInDate: string;
  checkOutDate: string;
  stayType?: 'OVERNIGHT' | 'SHORT_STAY' | string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  durationHours?: number | null;
  nightsCount: number;
  totalCharges: number;
  totalPayments: number;
  balanceDue: number;
  folioStatus: string;
  status: string;
  isOverdue: boolean;
}

export interface DailySheetInHouse {
  reservationId: string;
  reservationNumber: string;
  folioNumber: string;
  roomNumber: string;
  roomType: string;
  guestName: string;
  phone: string;
  vipLevel: string;
  adultsCount: number;
  childrenCount: number;
  checkInDate: string;
  checkOutDate: string;
  nightlyRate: number;
  totalCharges: number;
  totalPayments: number;
  balanceDue: number;
  source: string;
  specialRequests: string;
}

export interface DailySheetTransaction {
  id: string;
  timestamp: string;
  entryType: string;
  categoryOrMethod: string;
  roomNumber: string;
  reservationNumber: string;
  folioNumber: string;
  guestName: string;
  description: string;
  reference: string;
  amount: number;
}

export interface DailySheetRoomException {
  id: string;
  roomNumber: string;
  floor: number;
  roomType: string;
  occupancyStatus: string;
  cleanlinessStatus: string;
  notes: string;
}

export interface DailyInformationSheet {
  reportDate: string;
  generatedAt: string;
  property: PropertySummary | null;
  summary: DailySheetSummary;
  paymentBreakdown: Array<{ paymentMethod: string; count: number; total: number }>;
  sections: {
    arrivals: DailySheetArrival[];
    departures: DailySheetDeparture[];
    inHouse: DailySheetInHouse[];
    transactionsToday: DailySheetTransaction[];
    roomExceptions: DailySheetRoomException[];
  };
}

export function getErrorMessage(err: unknown, fallback = 'Unexpected error'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

export function getCurrencyPrefix(currency?: string): string {
  const code = (currency || 'LKR').toUpperCase();
  if (code === 'LKR') return 'Rs.';
  if (code === 'USD') return '$';
  if (code === 'EUR') return '€';
  if (code === 'GBP') return '£';
  return code;
}

export function formatMoney(amount: unknown, currency?: string): string {
  const num = Number(amount || 0);
  const absFormatted = Math.abs(num).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const prefix = getCurrencyPrefix(currency);
  return num < 0 ? `-${prefix} ${absFormatted}` : `${prefix} ${absFormatted}`;
}

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-LK', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeOnly(value?: string | Date | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-LK', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTime12h(time?: string | null): string {
  if (!time) return '';
  const match = /^(\d{2}):(\d{2})$/.exec(String(time).trim());
  if (!match) return String(time);
  const h = Number(match[1]);
  const m = match[2];
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m} ${period}`;
}

export function formatStayWindow(res?: {
  checkInDate?: string;
  checkOutDate?: string;
  stayType?: string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
} | null): string {
  if (!res) return '—';
  const inDate = res.checkInDate || '';
  const outDate = res.checkOutDate || '';
  const inTime = res.checkInTime ? formatTime12h(res.checkInTime) : '';
  const outTime = res.checkOutTime ? formatTime12h(res.checkOutTime) : '';
  if (res.stayType === 'SHORT_STAY' || (inDate && inDate === outDate)) {
    if (inTime && outTime) return `${inDate} · ${inTime} → ${outTime}`;
    return inDate || '—';
  }
  const left = inTime ? `${inDate} ${inTime}` : inDate;
  const right = outTime ? `${outDate} ${outTime}` : outDate;
  return `${left} → ${right}`;
}

export function formatStayDuration(res?: {
  stayType?: string;
  nightsCount?: number;
  durationHours?: number | null;
} | null): string {
  if (!res) return '';
  if (res.stayType === 'SHORT_STAY') {
    const hrs = Number(res.durationHours || 0);
    const hrsLabel = Number.isInteger(hrs) ? String(hrs) : hrs.toFixed(1);
    return `Short Stay · ${hrsLabel} ${hrs === 1 ? 'hr' : 'hrs'}`;
  }
  const n = Number(res.nightsCount || 1);
  return `${n} ${n === 1 ? 'Night' : 'Nights'}`;
}

export function getReservationRoomNumbers(res?: {
  room?: { roomNumber?: string } | null;
  reservationRooms?: Array<{ room?: { roomNumber?: string } | null; status?: string }>;
} | null): string[] {
  if (!res) return [];
  if (Array.isArray(res.reservationRooms) && res.reservationRooms.length > 0) {
    const nums = res.reservationRooms
      .map((rr) => rr.room?.roomNumber)
      .filter((n): n is string => Boolean(n));
    if (nums.length > 0) return nums;
  }
  return res.room?.roomNumber ? [res.room.roomNumber] : [];
}

export function getReservationRoomsCount(res?: {
  reservationRooms?: unknown[];
} | null): number {
  if (!res) return 1;
  return Array.isArray(res.reservationRooms) && res.reservationRooms.length > 0
    ? res.reservationRooms.length
    : 1;
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportDailySheetToCsv(sheet: DailyInformationSheet | null) {
  if (!sheet) return;
  const currency = sheet.property?.currency || 'LKR';
  const s = sheet.summary || {};
  const rows: unknown[][] = [];

  rows.push(['HOTEL DAILY INFORMATION SHEET']);
  rows.push(['Property', sheet.property?.name || 'Hotel Property']);
  rows.push(['Address', sheet.property?.address || '']);
  rows.push(['Phone / Email', `${sheet.property?.phone || ''} / ${sheet.property?.email || ''}`]);
  rows.push(['Report Date', sheet.reportDate]);
  rows.push(['Generated At', new Date(sheet.generatedAt || Date.now()).toLocaleString()]);
  rows.push(['Currency', currency]);
  rows.push([]);

  rows.push(['EXECUTIVE SUMMARY']);
  rows.push(['Metric', 'Value']);
  rows.push(['Total Rooms', s.totalRooms ?? 0]);
  rows.push(['Occupied Rooms', s.occupiedRooms ?? 0]);
  rows.push(['Occupancy Rate (%)', `${s.occupancyRate ?? 0}%`]);
  rows.push(['Available Clean Ready Rooms', s.availableReadyRooms ?? 0]);
  rows.push(['Dirty / In-Cleaning Rooms', (s.dirtyRooms ?? 0) + (s.inCleaningRooms ?? 0)]);
  rows.push(['Maintenance / Out of Service Rooms', s.maintenanceRooms ?? 0]);
  rows.push(['Expected Arrivals', s.expectedArrivalsCount ?? 0]);
  rows.push(['Checked-In Today', s.checkedInTodayCount ?? 0]);
  rows.push(['Pending Arrivals', s.pendingArrivalsCount ?? 0]);
  rows.push(['Overdue Arrivals', s.overdueArrivalsCount ?? 0]);
  rows.push(['Expected Departures', s.expectedDeparturesCount ?? 0]);
  rows.push(['Checked-Out Today', s.checkedOutTodayCount ?? 0]);
  rows.push(['Pending Departures', s.pendingDeparturesCount ?? 0]);
  rows.push(['In-House Rooms', s.inHouseRoomsCount ?? 0]);
  rows.push(['In-House Adults / Children', `${s.inHouseAdults ?? 0} / ${s.inHouseChildren ?? 0}`]);
  rows.push(['No-Shows / Cancellations', `${s.noShowCount ?? 0} / ${s.cancelledCount ?? 0}`]);
  rows.push([`ADR (${currency})`, Number(s.adr || 0).toFixed(2)]);
  rows.push([`RevPAR (${currency})`, Number(s.revPar || 0).toFixed(2)]);
  rows.push([`Lodging & Tax Posted Today (${currency})`, Number(s.lodgingAndTaxPostedToday || 0).toFixed(2)]);
  rows.push([`Restaurant POS Charges Today (${currency})`, Number(s.posChargesPostedToday || 0).toFixed(2)]);
  rows.push([`In-Room Extras Today (${currency})`, Number(s.inRoomExtrasPostedToday || 0).toFixed(2)]);
  rows.push([`Discounts & Voids Today (${currency})`, Number(s.discountsAndVoidsToday || 0).toFixed(2)]);
  rows.push([`Net Charges Posted Today (${currency})`, Number(s.totalChargesPostedToday || 0).toFixed(2)]);
  rows.push([`Payments Collected Today (${currency})`, Number(s.totalPaymentsToday || 0).toFixed(2)]);
  rows.push([`Refunds Issued Today (${currency})`, Number(s.totalRefundsToday || 0).toFixed(2)]);
  rows.push([`Net Collections Today (${currency})`, Number(s.netCollectionsToday || 0).toFixed(2)]);
  rows.push([`Open Guest Ledger Balance (${currency})`, Number(s.openGuestLedgerBalance || 0).toFixed(2)]);
  rows.push([]);

  rows.push(['PAYMENT COLLECTIONS BY METHOD']);
  rows.push(['Method', 'Transactions', `Total (${currency})`]);
  for (const p of sheet.paymentBreakdown || []) {
    rows.push([p.paymentMethod, p.count, Number(p.total || 0).toFixed(2)]);
  }
  rows.push([]);

  rows.push(['EXPECTED ARRIVALS']);
  rows.push([
    'Booking #',
    'Guest Name',
    'Phone',
    'Nationality',
    'Passport/ID',
    'Room Tier',
    'Room #',
    'Nights',
    'Adults/Children',
    `Rate (${currency})`,
    `Deposit (${currency})`,
    'Source',
    'Status',
    'Special Requests',
  ]);
  for (const a of sheet.sections?.arrivals || []) {
    rows.push([
      a.reservationNumber,
      a.guestName,
      a.phone,
      a.nationality,
      a.passportOrId,
      a.roomType,
      a.roomNumber,
      a.nightsCount,
      `${a.adultsCount}/${a.childrenCount}`,
      Number(a.nightlyRate || 0).toFixed(2),
      Number(a.depositPaid || 0).toFixed(2),
      a.source,
      a.status,
      a.specialRequests,
    ]);
  }
  rows.push([]);

  rows.push(['EXPECTED & OVERDUE DEPARTURES']);
  rows.push([
    'Room #',
    'Folio #',
    'Booking #',
    'Guest Name',
    'Check-In',
    'Check-Out',
    `Charges (${currency})`,
    `Paid (${currency})`,
    `Balance Due (${currency})`,
    'Status',
    'Overdue',
  ]);
  for (const d of sheet.sections?.departures || []) {
    rows.push([
      d.roomNumber,
      d.folioNumber,
      d.reservationNumber,
      d.guestName,
      d.checkInDate,
      d.checkOutDate,
      Number(d.totalCharges || 0).toFixed(2),
      Number(d.totalPayments || 0).toFixed(2),
      Number(d.balanceDue || 0).toFixed(2),
      d.status,
      d.isOverdue ? 'YES' : 'NO',
    ]);
  }
  rows.push([]);

  rows.push(['IN-HOUSE GUEST REGISTER']);
  rows.push([
    'Room #',
    'Room Type',
    'Folio #',
    'Booking #',
    'Guest Name',
    'VIP',
    'Phone',
    'Adults/Children',
    'Check-In',
    'Check-Out',
    `Nightly Rate (${currency})`,
    `Balance Due (${currency})`,
    'Special Requests',
  ]);
  for (const g of sheet.sections?.inHouse || []) {
    rows.push([
      g.roomNumber,
      g.roomType,
      g.folioNumber,
      g.reservationNumber,
      g.guestName,
      g.vipLevel,
      g.phone,
      `${g.adultsCount}/${g.childrenCount}`,
      g.checkInDate,
      g.checkOutDate,
      Number(g.nightlyRate || 0).toFixed(2),
      Number(g.balanceDue || 0).toFixed(2),
      g.specialRequests,
    ]);
  }
  rows.push([]);

  rows.push(["TODAY'S FOLIO TRANSACTIONS"]);
  rows.push([
    'Time',
    'Type',
    'Category / Method',
    'Room #',
    'Folio #',
    'Guest',
    'Description',
    'Ref / Receipt',
    `Amount (${currency})`,
  ]);
  for (const t of sheet.sections?.transactionsToday || []) {
    rows.push([
      formatTimeOnly(t.timestamp),
      t.entryType,
      t.categoryOrMethod,
      t.roomNumber,
      t.folioNumber,
      t.guestName,
      t.description,
      t.reference,
      Number(t.amount || 0).toFixed(2),
    ]);
  }
  rows.push([]);

  rows.push(['HOUSEKEEPING & MAINTENANCE EXCEPTIONS']);
  rows.push(['Room #', 'Floor', 'Room Type', 'Occupancy Status', 'Cleanliness Status', 'Notes']);
  for (const r of sheet.sections?.roomExceptions || []) {
    rows.push([r.roomNumber, r.floor, r.roomType, r.occupancyStatus, r.cleanlinessStatus, r.notes]);
  }

  const csvBody = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `daily-information-sheet-${sheet.reportDate || 'today'}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
