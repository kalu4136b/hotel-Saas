'use client';

import {
  FrontDeskOverview,
  FrontDeskReservation,
  FrontDeskRoom,
} from '../front-desk/components/frontDeskUtils';

export type AlertSeverity = 'CRITICAL' | 'WARNING' | 'INFO';

export type OperationalAlertActionType =
  | 'OPEN_FOLIO'
  | 'OPEN_CHECK_IN'
  | 'INSPECT_ROOM'
  | 'VIEW_RESERVATION'
  | 'OPEN_HOUSEKEEPING';

export interface OperationalAlert {
  id: string;
  severity: AlertSeverity;
  category: string;
  title: string;
  description: string;
  reference?: string;
  roomNumber?: string;
  actionLabel: string;
  actionType: OperationalAlertActionType;
  reservationId?: string;
  roomId?: string;
  href?: string;
}

export interface RoomReadinessSummary {
  totalRooms: number;
  sellableRooms: number;
  occupiedRooms: number;
  reservedRooms: number;
  readyRooms: number;
  dirtyRooms: number;
  inCleaningRooms: number;
  cleanAwaitingInspection: number;
  inspectedRooms: number;
  maintenanceRooms: number;
  outOfServiceRooms: number;
  occupancyRate: number;
}

export function isRoomReadyForCheckIn(room: FrontDeskRoom): boolean {
  return (
    room.status === 'AVAILABLE' &&
    (room.cleanlinessStatus === 'CLEAN' || room.cleanlinessStatus === 'INSPECTED')
  );
}

export function computeRoomReadiness(rooms: FrontDeskRoom[]): RoomReadinessSummary {
  const totalRooms = rooms.length;
  const maintenanceRooms = rooms.filter((r) => r.status === 'MAINTENANCE').length;
  const outOfServiceRooms = rooms.filter((r) => r.status === 'OUT_OF_SERVICE').length;
  const sellableRooms = Math.max(0, totalRooms - maintenanceRooms - outOfServiceRooms);
  const occupiedRooms = rooms.filter((r) => r.status === 'OCCUPIED').length;
  const reservedRooms = rooms.filter((r) => r.status === 'RESERVED').length;
  const readyRooms = rooms.filter((r) => isRoomReadyForCheckIn(r)).length;
  const dirtyRooms = rooms.filter((r) => r.cleanlinessStatus === 'DIRTY').length;
  const inCleaningRooms = rooms.filter((r) => r.cleanlinessStatus === 'IN_CLEANING').length;
  const cleanAwaitingInspection = rooms.filter(
    (r) =>
      r.cleanlinessStatus === 'CLEAN' &&
      r.status !== 'MAINTENANCE' &&
      r.status !== 'OUT_OF_SERVICE',
  ).length;
  const inspectedRooms = rooms.filter((r) => r.cleanlinessStatus === 'INSPECTED').length;

  const occupancyRate =
    sellableRooms > 0 ? Math.min(100, Math.round((occupiedRooms / sellableRooms) * 100)) : 0;

  return {
    totalRooms,
    sellableRooms,
    occupiedRooms,
    reservedRooms,
    readyRooms,
    dirtyRooms,
    inCleaningRooms,
    cleanAwaitingInspection,
    inspectedRooms,
    maintenanceRooms,
    outOfServiceRooms,
    occupancyRate,
  };
}

export interface DayMovementStats {
  arrivalsExpectedToday: FrontDeskReservation[];
  arrivalsCheckedInToday: FrontDeskReservation[];
  arrivalsPendingToday: FrontDeskReservation[];
  arrivalsUnassignedToday: FrontDeskReservation[];
  overdueArrivals: FrontDeskReservation[];
  departuresExpectedToday: FrontDeskReservation[];
  departuresCompletedToday: FrontDeskReservation[];
  departuresPendingToday: FrontDeskReservation[];
  overdueDepartures: FrontDeskReservation[];
  inHouse: FrontDeskReservation[];
  pendingAttention: FrontDeskReservation[];
}

export function computeDayMovements(
  reservations: FrontDeskReservation[],
  todayDate: string,
): DayMovementStats {
  const arrivalsPendingToday = reservations.filter(
    (r) => r.status === 'CONFIRMED' && r.checkInDate === todayDate,
  );
  const arrivalsCheckedInToday = reservations.filter(
    (r) => r.status === 'CHECKED_IN' && r.checkInDate === todayDate,
  );
  const arrivalsExpectedToday = [...arrivalsPendingToday, ...arrivalsCheckedInToday];
  const arrivalsUnassignedToday = arrivalsPendingToday.filter((r) => !r.roomId);
  const overdueArrivals = reservations.filter(
    (r) => r.status === 'CONFIRMED' && r.checkInDate < todayDate,
  );

  const departuresPendingToday = reservations.filter(
    (r) => r.status === 'CHECKED_IN' && r.checkOutDate === todayDate,
  );
  const departuresCompletedToday = reservations.filter(
    (r) => r.status === 'CHECKED_OUT' && r.checkOutDate === todayDate,
  );
  const departuresExpectedToday = [...departuresPendingToday, ...departuresCompletedToday];
  const overdueDepartures = reservations.filter(
    (r) => r.status === 'CHECKED_IN' && r.checkOutDate < todayDate,
  );

  const inHouse = reservations.filter((r) => r.status === 'CHECKED_IN');

  // Pending attention: overdue arrivals, overdue departures, unassigned today arrivals, or in-house/departing with balance due
  const pendingMap = new Map<string, FrontDeskReservation>();
  for (const r of [
    ...overdueDepartures,
    ...overdueArrivals,
    ...arrivalsUnassignedToday,
    ...departuresPendingToday.filter((d) => Number(d.folio?.balanceDue || 0) > 0.01),
    ...reservations.filter(
      (r) =>
        r.status === 'CONFIRMED' &&
        r.checkInDate === todayDate &&
        r.room &&
        (r.room.cleanlinessStatus === 'DIRTY' ||
          r.room.cleanlinessStatus === 'IN_CLEANING' ||
          r.room.status === 'MAINTENANCE' ||
          r.room.status === 'OUT_OF_SERVICE'),
    ),
  ]) {
    pendingMap.set(r.id, r);
  }

  return {
    arrivalsExpectedToday,
    arrivalsCheckedInToday,
    arrivalsPendingToday,
    arrivalsUnassignedToday,
    overdueArrivals,
    departuresExpectedToday,
    departuresCompletedToday,
    departuresPendingToday,
    overdueDepartures,
    inHouse,
    pendingAttention: Array.from(pendingMap.values()),
  };
}

export function buildOperationalAlerts(
  overview: FrontDeskOverview,
  movements: DayMovementStats,
  canViewFolio: boolean,
  canManageRooms: boolean,
): OperationalAlert[] {
  const alerts: OperationalAlert[] = [];
  const roomMap = new Map<string, FrontDeskRoom>(
    (overview.rooms || []).map((rm) => [rm.id, rm]),
  );

  // 1. Overdue departures (Critical)
  for (const res of movements.overdueDepartures) {
    alerts.push({
      id: `overdue-dep-${res.id}`,
      severity: 'CRITICAL',
      category: 'Late Checkout',
      title: `Overdue departure — ${res.guest?.fullName || 'Guest'}`,
      description: `Scheduled checkout was ${res.checkOutDate}. Confirm extension or complete checkout.`,
      reference: `#${res.reservationNumber}`,
      roomNumber: res.room?.roomNumber,
      actionLabel: canViewFolio ? 'Open Folio' : 'View Stay',
      actionType: canViewFolio ? 'OPEN_FOLIO' : 'VIEW_RESERVATION',
      reservationId: res.id,
      href: `/dashboard/pms/front-desk?resId=${res.id}`,
    });
  }

  // 2. Overdue arrivals / potential no-shows (Critical)
  for (const res of movements.overdueArrivals) {
    alerts.push({
      id: `overdue-arr-${res.id}`,
      severity: 'CRITICAL',
      category: 'Overdue Arrival',
      title: `Unchecked-in arrival — ${res.guest?.fullName || 'Guest'}`,
      description: `Expected check-in on ${res.checkInDate}. Check in guest or mark No-Show.`,
      reference: `#${res.reservationNumber}`,
      roomNumber: res.room?.roomNumber,
      actionLabel: 'Review Arrival',
      actionType: 'OPEN_CHECK_IN',
      reservationId: res.id,
      href: `/dashboard/pms/front-desk?tab=ARRIVALS`,
    });
  }

  // 3. Arrivals assigned to rooms that are NOT ready (Warning)
  for (const res of movements.arrivalsPendingToday) {
    const room = res.roomId ? roomMap.get(res.roomId) : undefined;
    if (!room) {
      alerts.push({
        id: `unassigned-arr-${res.id}`,
        severity: 'WARNING',
        category: 'Pending Room Assignment',
        title: `Unassigned arrival today — ${res.guest?.fullName || 'Guest'}`,
        description: `${res.roomType?.name || 'Room'} arrival expected today with no room assigned yet.`,
        reference: `#${res.reservationNumber}`,
        actionLabel: 'Assign & Check-In',
        actionType: 'OPEN_CHECK_IN',
        reservationId: res.id,
        href: `/dashboard/pms/front-desk?tab=ARRIVALS`,
      });
    } else if (
      room.cleanlinessStatus === 'DIRTY' ||
      room.cleanlinessStatus === 'IN_CLEANING' ||
      room.status === 'MAINTENANCE' ||
      room.status === 'OUT_OF_SERVICE'
    ) {
      alerts.push({
        id: `room-not-ready-${res.id}`,
        severity: 'WARNING',
        category: 'Arrival Room Not Ready',
        title: `Room #${room.roomNumber} is ${room.status === 'MAINTENANCE' || room.status === 'OUT_OF_SERVICE' ? room.status.replace(/_/g, ' ') : room.cleanlinessStatus.replace(/_/g, ' ')}`,
        description: `Pre-assigned to ${res.guest?.fullName || 'Guest'} arriving today.`,
        reference: `#${res.reservationNumber}`,
        roomNumber: room.roomNumber,
        actionLabel: canManageRooms ? 'Inspect Room' : 'Open Front Desk',
        actionType: canManageRooms ? 'INSPECT_ROOM' : 'OPEN_CHECK_IN',
        roomId: room.id,
        reservationId: res.id,
        href: `/dashboard/pms/housekeeping`,
      });
    }
  }

  // 4. Departures today with outstanding folio balance (Warning)
  if (canViewFolio) {
    for (const res of movements.departuresPendingToday) {
      const bal = Number(res.folio?.balanceDue || 0);
      if (bal > 0.01) {
        alerts.push({
          id: `dep-balance-${res.id}`,
          severity: 'WARNING',
          category: 'Outstanding Folio',
          title: `Checkout balance pending — ${res.guest?.fullName || 'Guest'}`,
          description: `Departing today with unsettled folio balance.`,
          reference: `#${res.reservationNumber}`,
          roomNumber: res.room?.roomNumber,
          actionLabel: 'Open Folio',
          actionType: 'OPEN_FOLIO',
          reservationId: res.id,
          href: `/dashboard/pms/front-desk?resId=${res.id}`,
        });
      }
    }
  }

  // 5. Blocked / Maintenance rooms (Info or Warning)
  const blockedRooms = (overview.rooms || []).filter(
    (r) => r.status === 'MAINTENANCE' || r.status === 'OUT_OF_SERVICE',
  );
  for (const room of blockedRooms.slice(0, 3)) {
    alerts.push({
      id: `blocked-room-${room.id}`,
      severity: 'INFO',
      category: room.status === 'MAINTENANCE' ? 'Maintenance' : 'Out of Service',
      title: `Room #${room.roomNumber} blocked from inventory`,
      description: room.notes?.trim() || `${room.roomType?.name || 'Room'} is currently ${room.status.replace(/_/g, ' ')}.`,
      roomNumber: room.roomNumber,
      actionLabel: 'Inspect Room',
      actionType: 'INSPECT_ROOM',
      roomId: room.id,
      href: `/dashboard/pms/rooms`,
    });
  }

  // 6. Dirty rooms needing housekeeping turnaround (Info summary if any)
  const dirtyCount = (overview.rooms || []).filter(
    (r) => r.cleanlinessStatus === 'DIRTY',
  ).length;
  if (dirtyCount > 0) {
    alerts.push({
      id: 'housekeeping-dirty-summary',
      severity: dirtyCount >= 5 ? 'WARNING' : 'INFO',
      category: 'Housekeeping Queue',
      title: `${dirtyCount} ${dirtyCount === 1 ? 'room requires' : 'rooms require'} cleaning`,
      description: 'Dirty rooms cannot be checked in until marked Clean or Inspected.',
      actionLabel: 'Housekeeping Board',
      actionType: 'OPEN_HOUSEKEEPING',
      href: '/dashboard/pms/housekeeping',
    });
  }

  // Sort: CRITICAL -> WARNING -> INFO
  const rank: Record<AlertSeverity, number> = { CRITICAL: 0, WARNING: 1, INFO: 2 };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export function buildOperationalInsights(
  readiness: RoomReadinessSummary,
  movements: DayMovementStats,
  openBalance: number,
  currency?: string,
): string[] {
  const insights: string[] = [];

  if (movements.arrivalsUnassignedToday.length > 0) {
    insights.push(
      `${movements.arrivalsUnassignedToday.length} arrival${movements.arrivalsUnassignedToday.length === 1 ? '' : 's'} today still need room assignment (${readiness.readyRooms} ready room${readiness.readyRooms === 1 ? '' : 's'} available).`,
    );
  }
  if (movements.overdueDepartures.length > 0) {
    insights.push(
      `${movements.overdueDepartures.length} overdue departure${movements.overdueDepartures.length === 1 ? '' : 's'} may delay room turnaround for incoming guests.`,
    );
  }
  if (readiness.dirtyRooms + readiness.inCleaningRooms > 0 && movements.arrivalsPendingToday.length > 0) {
    insights.push(
      `${readiness.dirtyRooms} dirty and ${readiness.inCleaningRooms} in-cleaning rooms in queue while ${movements.arrivalsPendingToday.length} arrival${movements.arrivalsPendingToday.length === 1 ? '' : 's'} remain pending today.`,
    );
  }
  if (openBalance > 0) {
    const formatted = `${currency || 'Rs.'} ${openBalance.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    insights.push(`Open guest ledger currently holds ${formatted} across active folios.`);
  }
  if (insights.length === 0) {
    insights.push(
      `Property operations are balanced: ${readiness.readyRooms} ready room${readiness.readyRooms === 1 ? '' : 's'} and ${movements.inHouse.length} active in-house stay${movements.inHouse.length === 1 ? '' : 's'}.`,
    );
  }
  return insights;
}
