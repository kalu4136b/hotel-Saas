'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  DoorOpen,
  LogOut,
  Key,
  Clock,
  Search,
  Star,
  MessageSquare,
  Receipt,
  CheckCircle2,
  AlertTriangle,
  Users,
} from 'lucide-react';
import {
  FrontDeskReservation,
  FrontDeskRoom,
  formatMoney,
} from '../front-desk/components/frontDeskUtils';
import { DayMovementStats, isRoomReadyForCheckIn } from './pmsHubTypes';

export type GuestBoardTab = 'ARRIVALS' | 'DEPARTURES' | 'IN_HOUSE' | 'PENDING';

interface PmsGuestOperationsBoardProps {
  activeTab: GuestBoardTab;
  onTabChange: (tab: GuestBoardTab) => void;
  movements: DayMovementStats;
  roomsById: Map<string, FrontDeskRoom>;
  todayDate: string;
  currency?: string;
  canFrontDesk: boolean;
  onOpenFolio: (reservationId: string) => void;
}

export default function PmsGuestOperationsBoard({
  activeTab,
  onTabChange,
  movements,
  roomsById,
  todayDate,
  currency,
  canFrontDesk,
  onOpenFolio,
}: PmsGuestOperationsBoardProps) {
  const [search, setSearch] = useState('');

  const tabs: {
    id: GuestBoardTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'ARRIVALS',
      label: 'Arrivals',
      count: movements.arrivalsExpectedToday.length,
      icon: <DoorOpen className="w-3.5 h-3.5" />,
    },
    {
      id: 'DEPARTURES',
      label: 'Departures',
      count: movements.departuresExpectedToday.length + movements.overdueDepartures.length,
      icon: <LogOut className="w-3.5 h-3.5" />,
    },
    {
      id: 'IN_HOUSE',
      label: 'In-House',
      count: movements.inHouse.length,
      icon: <Key className="w-3.5 h-3.5" />,
    },
    {
      id: 'PENDING',
      label: 'Pending',
      count: movements.pendingAttention.length,
      icon: <Clock className="w-3.5 h-3.5" />,
    },
  ];

  const activeList = useMemo(() => {
    let base: FrontDeskReservation[] = [];
    if (activeTab === 'ARRIVALS') {
      base = movements.arrivalsExpectedToday;
    } else if (activeTab === 'DEPARTURES') {
      base = [...movements.overdueDepartures, ...movements.departuresExpectedToday];
    } else if (activeTab === 'IN_HOUSE') {
      base = movements.inHouse;
    } else {
      base = movements.pendingAttention;
    }

    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (r) =>
        r.guest?.fullName?.toLowerCase().includes(q) ||
        r.reservationNumber?.toLowerCase().includes(q) ||
        r.room?.roomNumber?.toLowerCase().includes(q) ||
        r.roomType?.name?.toLowerCase().includes(q) ||
        r.source?.toLowerCase().includes(q),
    );
  }, [activeTab, movements, search]);

  return (
    <section className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
      {/* Header + Underline Tabs (consistent with Front Desk Folio design) */}
      <div className="px-5 pt-4 border-b border-[#E2E8F0]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A]">
              Today&apos;s Guest Operations
            </h2>
            <p className="text-[11px] text-[#64748B]">
              Live arrivals, departures, in-house stays, and reservations needing action
            </p>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search guest, ref, room..."
              className="w-full pl-8 pr-3 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs focus:bg-white focus:outline-none focus:border-[#00C48C]"
            />
          </div>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto -mb-px">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-[#00C48C] text-[#00C48C]'
                    : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded-full ${
                    isActive
                      ? 'bg-[#ECFDF5] text-[#065F46]'
                      : 'bg-[#F1F5F9] text-[#64748B]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Table / Responsive List */}
      <div className="overflow-x-auto">
        {activeList.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-xs font-bold text-[#334155]">
              No matching records in {tabs.find((t) => t.id === activeTab)?.label}
            </p>
            <p className="text-[11px] text-[#94A3B8] mt-1">
              {search
                ? 'Try clearing your search filter.'
                : 'New bookings and live front desk updates will appear here automatically.'}
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                <th className="py-2.5 px-4">Guest &amp; Ref</th>
                <th className="py-2.5 px-3">Room / Readiness</th>
                <th className="py-2.5 px-3">Stay &amp; Guests</th>
                <th className="py-2.5 px-3">Status / Balance</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] text-xs">
              {activeList.slice(0, 12).map((res) => {
                const assignedRoom = res.roomId ? roomsById.get(res.roomId) : res.room;
                const roomReady = assignedRoom ? isRoomReadyForCheckIn(assignedRoom) : false;
                const isOverdueDep =
                  res.status === 'CHECKED_IN' && res.checkOutDate < todayDate;
                const isOverdueArr =
                  res.status === 'CONFIRMED' && res.checkInDate < todayDate;
                const balanceDue = Number(res.folio?.balanceDue || 0);
                const guestCount =
                  Number(res.adultsCount || 0) + Number(res.childrenCount || 0);
                const isVip =
                  res.guest?.vipLevel && res.guest.vipLevel !== 'STANDARD';

                return (
                  <tr
                    key={res.id}
                    className="hover:bg-[#F8FAFC]/80 transition-colors"
                  >
                    {/* Guest & Ref */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#0F172A]">
                          {res.guest?.fullName || 'Guest'}
                        </span>
                        {isVip && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                            <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                            {res.guest?.vipLevel}
                          </span>
                        )}
                        {res.specialRequests && (
                          <span
                            title={res.specialRequests}
                            className="inline-flex items-center text-sky-600"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#64748B] flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-semibold">
                          #{res.reservationNumber}
                        </span>
                        <span>·</span>
                        <span className="uppercase text-[10px] font-semibold">
                          {res.source || 'DIRECT'}
                        </span>
                      </div>
                    </td>

                    {/* Room / Readiness */}
                    <td className="py-3 px-3">
                      {assignedRoom ? (
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-[#0F172A] text-white">
                              #{assignedRoom.roomNumber}
                            </span>
                            <span className="text-[11px] text-[#475569] truncate max-w-[120px]">
                              {res.roomType?.name || assignedRoom.roomType?.name || 'Room'}
                            </span>
                          </div>
                          {res.status === 'CONFIRMED' && (
                            <div className="mt-1">
                              {roomReady ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#059669]">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Ready ({assignedRoom.cleanlinessStatus})
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600">
                                  <AlertTriangle className="w-3 h-3" />
                                  Not Ready ({assignedRoom.cleanlinessStatus})
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                            Unassigned
                          </span>
                          <div className="text-[11px] text-[#64748B] mt-0.5">
                            {res.roomType?.name || 'Any Room'}
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Stay & Guests */}
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-mono text-[11px] font-semibold text-[#0F172A]">
                        {res.checkInDate} → {res.checkOutDate}
                      </div>
                      <div className="text-[11px] text-[#64748B] flex items-center gap-1.5 mt-0.5">
                        <span>{res.nightsCount || 1} nt</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Users className="w-3 h-3" />
                          {guestCount || 1}
                        </span>
                      </div>
                    </td>

                    {/* Status / Balance */}
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            isOverdueDep || isOverdueArr
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : res.status === 'CHECKED_IN'
                              ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                              : res.status === 'CHECKED_OUT'
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : 'bg-sky-50 text-sky-700 border-sky-200'
                          }`}
                        >
                          {isOverdueDep
                            ? 'OVERDUE OUT'
                            : isOverdueArr
                            ? 'OVERDUE ARR'
                            : res.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      {canFrontDesk && res.folio && (
                        <div
                          className={`font-mono text-[11px] font-bold mt-1 ${
                            balanceDue > 0.01 ? 'text-amber-700' : 'text-[#059669]'
                          }`}
                        >
                          {balanceDue > 0.01
                            ? `Due: ${formatMoney(balanceDue, currency)}`
                            : 'Settled'}
                        </div>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canFrontDesk && res.folio && (
                          <button
                            type="button"
                            onClick={() => onOpenFolio(res.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] border border-[#A7F3D0] text-[11px] font-bold transition-colors"
                          >
                            <Receipt className="w-3 h-3" />
                            <span>Folio</span>
                          </button>
                        )}
                        {canFrontDesk && res.status === 'CONFIRMED' && (
                          <Link
                            href={`/dashboard/pms/front-desk?tab=ARRIVALS`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#00C48C] hover:bg-[#00B07D] text-white text-[11px] font-bold transition-colors"
                          >
                            <Key className="w-3 h-3" />
                            <span>Check-In</span>
                          </Link>
                        )}
                        {canFrontDesk && res.status === 'CHECKED_IN' && !res.folio && (
                          <Link
                            href={`/dashboard/pms/front-desk?resId=${res.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] text-[#334155] hover:border-[#00C48C] text-[11px] font-bold"
                          >
                            <span>Open</span>
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {activeList.length > 12 && (
        <div className="px-5 py-2.5 bg-[#F8FAFC] border-t border-[#F1F5F9] flex items-center justify-between text-[11px] text-[#64748B]">
          <span>
            Showing 12 of {activeList.length} records
          </span>
          <Link
            href={
              activeTab === 'ARRIVALS'
                ? '/dashboard/pms/front-desk?tab=ARRIVALS'
                : activeTab === 'DEPARTURES'
                ? '/dashboard/pms/front-desk?tab=DEPARTURES'
                : '/dashboard/pms/front-desk'
            }
            className="font-bold text-[#00C48C] hover:underline"
          >
            View all in Front Desk →
          </Link>
        </div>
      )}
    </section>
  );
}
