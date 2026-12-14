'use client';

import React from 'react';
import {
  TrendingUp,
  DoorOpen,
  LogOut,
  BedDouble,
  AlertTriangle,
} from 'lucide-react';
import { DayMovementStats, RoomReadinessSummary } from './pmsHubTypes';

interface PmsKpiStripProps {
  readiness: RoomReadinessSummary;
  movements: DayMovementStats;
  onSelectArrivals: () => void;
  onSelectDepartures: () => void;
  onSelectInHouse: () => void;
  onJumpToRoomBoard: () => void;
}

export default function PmsKpiStrip({
  readiness,
  movements,
  onSelectArrivals,
  onSelectDepartures,
  onSelectInHouse,
  onJumpToRoomBoard,
}: PmsKpiStripProps) {
  const blockedCount = readiness.maintenanceRooms + readiness.outOfServiceRooms;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
      {/* KPI 1: Occupancy */}
      <button
        type="button"
        onClick={onSelectInHouse}
        className="text-left bg-white rounded-2xl border border-[#E2E8F0] hover:border-[#00C48C] p-4 shadow-xs transition-colors group"
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Occupancy
          </span>
          <div className="w-8 h-8 rounded-lg bg-[#ECFDF5] text-[#00C48C] flex items-center justify-center">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="text-2xl sm:text-3xl font-extrabold font-mono text-[#0F172A]">
            {readiness.occupancyRate}%
          </span>
          <span className="text-xs font-semibold text-[#64748B]">
            {readiness.occupiedRooms} / {readiness.sellableRooms} sellable
          </span>
        </div>
        <div className="mt-2.5 w-full bg-[#F1F5F9] rounded-full h-1.5 overflow-hidden">
          <div
            className="bg-[#00C48C] h-full rounded-full transition-all duration-300"
            style={{ width: `${readiness.occupancyRate}%` }}
          />
        </div>
        <div className="mt-2 text-[11px] text-[#64748B] flex items-center justify-between">
          <span>{movements.inHouse.length} active stays</span>
          {blockedCount > 0 ? (
            <span className="text-rose-600 font-semibold">{blockedCount} blocked</span>
          ) : (
            <span className="text-[#00C48C] font-semibold">All sellable</span>
          )}
        </div>
      </button>

      {/* KPI 2: Arrivals Today */}
      <button
        type="button"
        onClick={onSelectArrivals}
        className="text-left bg-white rounded-2xl border border-[#E2E8F0] hover:border-[#0284C7] p-4 shadow-xs transition-colors group"
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Arrivals Today
          </span>
          <div className="w-8 h-8 rounded-lg bg-sky-50 text-[#0284C7] flex items-center justify-center">
            <DoorOpen className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="text-2xl sm:text-3xl font-extrabold font-mono text-[#0F172A]">
            {movements.arrivalsExpectedToday.length}
          </span>
          <span className="text-xs font-semibold text-[#64748B]">
            expected today
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <span className="font-semibold text-[#059669]">
            {movements.arrivalsCheckedInToday.length} checked in
          </span>
          <span className="font-semibold text-[#0284C7]">
            {movements.arrivalsPendingToday.length} pending
          </span>
          {movements.arrivalsUnassignedToday.length > 0 && (
            <span className="font-bold text-amber-600">
              {movements.arrivalsUnassignedToday.length} unassigned
            </span>
          )}
        </div>
      </button>

      {/* KPI 3: Departures Today */}
      <button
        type="button"
        onClick={onSelectDepartures}
        className="text-left bg-white rounded-2xl border border-[#E2E8F0] hover:border-violet-400 p-4 shadow-xs transition-colors group"
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Departures Today
          </span>
          <div className="w-8 h-8 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center">
            <LogOut className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="text-2xl sm:text-3xl font-extrabold font-mono text-[#0F172A]">
            {movements.departuresExpectedToday.length}
          </span>
          <span className="text-xs font-semibold text-[#64748B]">
            scheduled out
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <span className="font-semibold text-[#059669]">
            {movements.departuresCompletedToday.length} completed
          </span>
          <span className="font-semibold text-violet-600">
            {movements.departuresPendingToday.length} pending
          </span>
          {movements.overdueDepartures.length > 0 && (
            <span className="inline-flex items-center gap-1 font-bold text-rose-600">
              <AlertTriangle className="w-3 h-3" />
              {movements.overdueDepartures.length} overdue
            </span>
          )}
        </div>
      </button>

      {/* KPI 4: Room Readiness */}
      <button
        type="button"
        onClick={onJumpToRoomBoard}
        className="text-left bg-white rounded-2xl border border-[#E2E8F0] hover:border-amber-400 p-4 shadow-xs transition-colors group"
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Room Readiness
          </span>
          <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
            <BedDouble className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="text-2xl sm:text-3xl font-extrabold font-mono text-[#00C48C]">
            {readiness.readyRooms}
          </span>
          <span className="text-xs font-semibold text-[#64748B]">
            ready to assign
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
          <span className="font-semibold text-amber-600">
            {readiness.dirtyRooms} dirty
          </span>
          <span className="font-semibold text-sky-600">
            {readiness.inCleaningRooms} cleaning
          </span>
          {blockedCount > 0 && (
            <span className="font-semibold text-rose-600">
              {blockedCount} OOO/Maint
            </span>
          )}
        </div>
      </button>
    </div>
  );
}
