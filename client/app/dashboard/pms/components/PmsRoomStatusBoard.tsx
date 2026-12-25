'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  BedDouble,
  Wrench,
  Sparkles,
  CheckCircle2,
  X,
  ArrowRight,
  Receipt,
  User,
  Layers,
  Loader2,
} from 'lucide-react';
import {
  FrontDeskReservation,
  FrontDeskRoom,
  formatMoney,
  getErrorMessage,
} from '../front-desk/components/frontDeskUtils';
import { pmsApi } from '@/lib/api';
import { isRoomReadyForCheckIn } from './pmsHubTypes';

export type RoomBoardFilter =
  | 'ALL'
  | 'READY'
  | 'OCCUPIED'
  | 'RESERVED'
  | 'DIRTY'
  | 'IN_CLEANING'
  | 'CLEAN'
  | 'INSPECTED'
  | 'MAINTENANCE'
  | 'OUT_OF_SERVICE';

interface PmsRoomStatusBoardProps {
  rooms: FrontDeskRoom[];
  reservations: FrontDeskReservation[];
  currency?: string;
  canManageRooms: boolean;
  canHousekeeping: boolean;
  canFrontDesk: boolean;
  selectedRoomId: string | null;
  onSelectRoom: (roomId: string | null) => void;
  onOpenFolio: (reservationId: string) => void;
  onRoomMutated: () => Promise<void>;
}

const FILTER_OPTIONS: { id: RoomBoardFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'READY', label: 'Ready' },
  { id: 'OCCUPIED', label: 'Occupied' },
  { id: 'RESERVED', label: 'Reserved' },
  { id: 'DIRTY', label: 'Dirty' },
  { id: 'IN_CLEANING', label: 'Cleaning' },
  { id: 'CLEAN', label: 'Clean' },
  { id: 'INSPECTED', label: 'Inspected' },
  { id: 'MAINTENANCE', label: 'Maintenance' },
  { id: 'OUT_OF_SERVICE', label: 'Out of Service' },
];

export default function PmsRoomStatusBoard({
  rooms,
  reservations,
  currency,
  canManageRooms,
  canHousekeeping,
  canFrontDesk,
  selectedRoomId,
  onSelectRoom,
  onOpenFolio,
  onRoomMutated,
}: PmsRoomStatusBoardProps) {
  const [filter, setFilter] = useState<RoomBoardFilter>('ALL');
  const [search, setSearch] = useState('');
  const [updatingAction, setUpdatingAction] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  // Map roomId -> active CHECKED_IN or CONFIRMED reservation
  const activeResByRoomId = useMemo(() => {
    const map = new Map<string, FrontDeskReservation>();
    for (const r of reservations) {
      if (!r.roomId) continue;
      if (r.status === 'CHECKED_IN') {
        map.set(r.roomId, r);
      } else if (r.status === 'CONFIRMED' && !map.has(r.roomId)) {
        map.set(r.roomId, r);
      }
    }
    return map;
  }, [reservations]);

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rooms.filter((room) => {
      // Status filter
      if (filter === 'READY' && !isRoomReadyForCheckIn(room)) return false;
      if (filter === 'OCCUPIED' && room.status !== 'OCCUPIED') return false;
      if (filter === 'RESERVED' && room.status !== 'RESERVED') return false;
      if (filter === 'DIRTY' && room.cleanlinessStatus !== 'DIRTY') return false;
      if (filter === 'IN_CLEANING' && room.cleanlinessStatus !== 'IN_CLEANING') return false;
      if (filter === 'CLEAN' && room.cleanlinessStatus !== 'CLEAN') return false;
      if (filter === 'INSPECTED' && room.cleanlinessStatus !== 'INSPECTED') return false;
      if (filter === 'MAINTENANCE' && room.status !== 'MAINTENANCE') return false;
      if (filter === 'OUT_OF_SERVICE' && room.status !== 'OUT_OF_SERVICE') return false;

      if (!q) return true;
      const res = activeResByRoomId.get(room.id);
      return (
        room.roomNumber?.toLowerCase().includes(q) ||
        room.roomType?.name?.toLowerCase().includes(q) ||
        res?.guest?.fullName?.toLowerCase().includes(q) ||
        res?.reservationNumber?.toLowerCase().includes(q)
      );
    });
  }, [rooms, filter, search, activeResByRoomId]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId],
  );
  const selectedRoomRes = selectedRoom
    ? activeResByRoomId.get(selectedRoom.id) || null
    : null;

  const handleCleanlinessChange = async (roomId: string, nextStatus: string) => {
    setDrawerError(null);
    setUpdatingAction(`clean:${nextStatus}`);
    try {
      await pmsApi.updateCleanliness(roomId, nextStatus);
      await onRoomMutated();
    } catch (err: unknown) {
      setDrawerError(getErrorMessage(err, 'Failed to update housekeeping status'));
    } finally {
      setUpdatingAction(null);
    }
  };

  const handleOccupancyChange = async (roomId: string, nextStatus: string) => {
    setDrawerError(null);
    setUpdatingAction(`occ:${nextStatus}`);
    try {
      await pmsApi.updateOccupancy(roomId, nextStatus);
      await onRoomMutated();
    } catch (err: unknown) {
      setDrawerError(getErrorMessage(err, 'Failed to update room status'));
    } finally {
      setUpdatingAction(null);
    }
  };

  const getOccupancyBadge = (status: string) => {
    switch (status) {
      case 'AVAILABLE':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'OCCUPIED':
        return 'bg-violet-50 text-violet-700 border-violet-200';
      case 'RESERVED':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'MAINTENANCE':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'OUT_OF_SERVICE':
        return 'bg-slate-200 text-slate-700 border-slate-300';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const getCleanlinessBadge = (status: string) => {
    switch (status) {
      case 'INSPECTED':
        return 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]';
      case 'CLEAN':
        return 'bg-teal-50 text-teal-700 border-teal-200';
      case 'IN_CLEANING':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'DIRTY':
      default:
        return 'bg-amber-50 text-amber-700 border-amber-200';
    }
  };

  return (
    <section
      id="pms-room-status-board"
      className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden"
    >
      {/* Header + Search */}
      <div className="px-5 py-4 border-b border-[#F1F5F9] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BedDouble className="w-4 h-4 text-[#00C48C]" />
              <h2 className="text-sm font-bold text-[#0F172A]">Room Status Board</h2>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[#475569]">
                {filteredRooms.length} / {rooms.length}
              </span>
            </div>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              Occupancy and housekeeping tracked independently — click any room for details &amp; actions
            </p>
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search room #, type, guest..."
              className="w-full pl-8 pr-3 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs focus:bg-white focus:outline-none focus:border-[#00C48C]"
            />
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors border ${
                  active
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:border-[#CBD5E1]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Room Cards Grid */}
      <div className="p-4">
        {filteredRooms.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#64748B]">
            No rooms match the current filter.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
            {filteredRooms.map((room) => {
              const ready = isRoomReadyForCheckIn(room);
              const activeRes = activeResByRoomId.get(room.id);
              const isBlocked =
                room.status === 'MAINTENANCE' || room.status === 'OUT_OF_SERVICE';

              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => {
                    setDrawerError(null);
                    onSelectRoom(room.id);
                  }}
                  className={`text-left p-3 rounded-xl border transition-all hover:shadow-xs focus:outline-none ${
                    selectedRoomId === room.id
                      ? 'border-[#00C48C] ring-1 ring-[#00C48C] bg-[#ECFDF5]/30'
                      : isBlocked
                      ? 'border-rose-200 bg-rose-50/30 hover:border-rose-300'
                      : room.status === 'OCCUPIED'
                      ? 'border-violet-200 bg-violet-50/25 hover:border-violet-300'
                      : ready
                      ? 'border-emerald-200 bg-emerald-50/25 hover:border-emerald-300'
                      : 'border-amber-200 bg-amber-50/25 hover:border-amber-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-sm font-extrabold text-[#0F172A]">
                      #{room.roomNumber}
                    </span>
                    {ready ? (
                      <span
                        title="Ready for Check-In"
                        className="inline-flex items-center gap-0.5 text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#00C48C] text-white"
                      >
                        Ready
                      </span>
                    ) : isBlocked ? (
                      <Wrench className="w-3.5 h-3.5 text-rose-600" />
                    ) : null}
                  </div>

                  <div className="text-[11px] font-semibold text-[#475569] truncate mt-0.5">
                    {room.roomType?.name || 'Standard'}
                    {room.floor ? ` · F${room.floor}` : ''}
                  </div>

                  {activeRes && (
                    <div className="text-[10px] font-bold text-[#0F172A] truncate mt-1 flex items-center gap-1">
                      <User className="w-2.5 h-2.5 text-[#64748B] shrink-0" />
                      <span className="truncate">{activeRes.guest?.fullName}</span>
                    </div>
                  )}

                  {/* Strictly separated Occupancy vs Housekeeping dimensions */}
                  <div className="mt-2 pt-2 border-t border-[#E2E8F0]/70 flex flex-wrap items-center gap-1">
                    <span
                      className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${getOccupancyBadge(
                        room.status,
                      )}`}
                    >
                      {room.status.replace(/_/g, ' ')}
                    </span>
                    <span
                      className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${getCleanlinessBadge(
                        room.cleanlinessStatus,
                      )}`}
                    >
                      {room.cleanlinessStatus.replace(/_/g, ' ')}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Links */}
      <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00C48C]" /> Ready
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-violet-600" /> Occupied
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" /> Dirty / Not Ready
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-600" /> Maintenance / OOO
          </span>
        </div>
        <div className="flex items-center gap-4">
          {canHousekeeping && (
            <Link
              href="/dashboard/pms/housekeeping"
              className="font-bold text-[#0F172A] hover:text-[#00C48C] inline-flex items-center gap-1"
            >
              <span>Housekeeping</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          )}
          {canManageRooms && (
            <Link
              href="/dashboard/pms/rooms"
              className="font-bold text-[#00C48C] hover:underline inline-flex items-center gap-1"
            >
              <span>Manage Rooms</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          )}
        </div>
      </div>

      {/* Contextual Room Detail Drawer */}
      {selectedRoom && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) onSelectRoom(null);
          }}
          className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-xs z-50 flex justify-end"
        >
          <div className="bg-white w-full max-w-md h-full shadow-2xl border-l border-[#E2E8F0] flex flex-col">
            <div className="px-5 py-4 border-b border-[#F1F5F9] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#0F172A] text-white font-mono text-sm font-extrabold flex items-center justify-center">
                  #{selectedRoom.roomNumber}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    {selectedRoom.roomType?.name || 'Standard Room'}
                  </h3>
                  <p className="text-[11px] text-[#64748B] flex items-center gap-1.5">
                    <Layers className="w-3 h-3" />
                    <span>Floor {selectedRoom.floor ?? 1}</span>
                    {selectedRoom.roomType?.basePricePerNight !== undefined && (
                      <>
                        <span>·</span>
                        <span className="font-mono font-semibold text-[#0F172A]">
                          {formatMoney(selectedRoom.roomType.basePricePerNight, currency)}/nt
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectRoom(null)}
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F1F5F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {drawerError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {drawerError}
                </div>
              )}

              {/* Operational Status Breakdown */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Occupancy Status
                  </span>
                  <div className="mt-1.5">
                    <span
                      className={`inline-block text-xs font-bold px-2 py-0.5 rounded border ${getOccupancyBadge(
                        selectedRoom.status,
                      )}`}
                    >
                      {selectedRoom.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Housekeeping Status
                  </span>
                  <div className="mt-1.5">
                    <span
                      className={`inline-block text-xs font-bold px-2 py-0.5 rounded border ${getCleanlinessBadge(
                        selectedRoom.cleanlinessStatus,
                      )}`}
                    >
                      {selectedRoom.cleanlinessStatus.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Readiness Evaluation */}
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2.5 ${
                  isRoomReadyForCheckIn(selectedRoom)
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="font-semibold">
                  {isRoomReadyForCheckIn(selectedRoom)
                    ? 'Room is vacant and clean — ready for immediate assignment.'
                    : 'Not assignable until both vacant (AVAILABLE) and CLEAN or INSPECTED.'}
                </span>
              </div>

              {/* Active Guest / Reservation */}
              {selectedRoomRes && (
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      {selectedRoomRes.status === 'CHECKED_IN'
                        ? 'Current In-House Guest'
                        : 'Assigned Reservation'}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[#0F172A]">
                      #{selectedRoomRes.reservationNumber}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#0F172A]">
                    {selectedRoomRes.guest?.fullName}
                  </p>
                  <p className="text-xs text-[#64748B] font-mono">
                    {selectedRoomRes.checkInDate} → {selectedRoomRes.checkOutDate} (
                    {selectedRoomRes.nightsCount || 1} nt)
                  </p>
                  {canFrontDesk && selectedRoomRes.folio && (
                    <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-between">
                      <span className="text-xs text-[#64748B]">
                        Folio Balance:{' '}
                        <strong className="font-mono text-[#0F172A]">
                          {formatMoney(selectedRoomRes.folio.balanceDue, currency)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRoom(null);
                          onOpenFolio(selectedRoomRes.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span>Open Folio</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Room Notes */}
              {selectedRoom.notes && (
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Room Notes
                  </span>
                  <p className="text-xs text-[#334155] mt-1">{selectedRoom.notes}</p>
                </div>
              )}

              {/* Housekeeping Quick Actions */}
              {(canHousekeeping || canManageRooms) && (
                <div>
                  <h4 className="text-xs font-bold text-[#0F172A] mb-2 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#00C48C]" />
                    <span>Update Housekeeping Status</span>
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    {(['CLEAN', 'INSPECTED', 'IN_CLEANING', 'DIRTY'] as const).map(
                      (status) => {
                        const isCurrent = selectedRoom.cleanlinessStatus === status;
                        const isBusy = updatingAction === `clean:${status}`;
                        return (
                          <button
                            key={status}
                            type="button"
                            disabled={isCurrent || Boolean(updatingAction)}
                            onClick={() =>
                              handleCleanlinessChange(selectedRoom.id, status)
                            }
                            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                              isCurrent
                                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                                : 'bg-white hover:bg-[#F8FAFC] text-[#334155] border-[#CBD5E1] disabled:opacity-50'
                            }`}
                          >
                            {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>{status.replace(/_/g, ' ')}</span>
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>
              )}

              {/* Maintenance / Out of Service Controls (only when not OCCUPIED) */}
              {canManageRooms && selectedRoom.status !== 'OCCUPIED' && (
                <div>
                  <h4 className="text-xs font-bold text-[#0F172A] mb-2 flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-rose-500" />
                    <span>Inventory / Maintenance Condition</span>
                  </h4>
                  <div className="grid grid-cols-3 gap-2">
                    {(['AVAILABLE', 'MAINTENANCE', 'OUT_OF_SERVICE'] as const).map(
                      (status) => {
                        const isCurrent = selectedRoom.status === status;
                        const isBusy = updatingAction === `occ:${status}`;
                        return (
                          <button
                            key={status}
                            type="button"
                            disabled={isCurrent || Boolean(updatingAction)}
                            onClick={() =>
                              handleOccupancyChange(selectedRoom.id, status)
                            }
                            className={`px-2 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition-colors ${
                              isCurrent
                                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                                : 'bg-white hover:bg-[#F8FAFC] text-[#334155] border-[#CBD5E1] disabled:opacity-50'
                            }`}
                          >
                            {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>
                              {status === 'OUT_OF_SERVICE'
                                ? 'Out of Svc'
                                : status === 'MAINTENANCE'
                                ? 'Maint.'
                                : 'Available'}
                            </span>
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#F1F5F9] bg-[#F8FAFC] flex items-center justify-between gap-2">
              <Link
                href="/dashboard/pms/rooms"
                className="text-xs font-bold text-[#00C48C] hover:underline"
              >
                Open Rooms &amp; Inventory →
              </Link>
              <button
                type="button"
                onClick={() => onSelectRoom(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-bold text-[#334155]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
