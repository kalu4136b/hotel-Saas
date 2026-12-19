'use client';

import React from 'react';
import Link from 'next/link';
import {
  Plus,
  UserPlus,
  Key,
  Sparkles,
  BedDouble,
  FileSpreadsheet,
  Users,
  Star,
  MessageSquare,
  ArrowRight,
  Wallet,
  CalendarCheck,
} from 'lucide-react';
import {
  FrontDeskKpis,
  FrontDeskReservation,
  formatMoney,
} from '../front-desk/components/frontDeskUtils';
import { DayMovementStats, RoomReadinessSummary, buildOperationalInsights } from './pmsHubTypes';

interface PmsSidebarPanelsProps {
  readiness: RoomReadinessSummary;
  movements: DayMovementStats;
  kpis: FrontDeskKpis;
  todayDate: string;
  currency?: string;
  canFrontDesk: boolean;
  canReservations: boolean;
  canManageRooms: boolean;
  canHousekeeping: boolean;
  aiEnabled: boolean;
  onOpenWalkIn: () => void;
  onOpenFolio: (reservationId: string) => void;
  onSelectArrivalsTab: () => void;
}

export default function PmsSidebarPanels({
  readiness,
  movements,
  kpis,
  todayDate,
  currency,
  canFrontDesk,
  canReservations,
  canManageRooms,
  canHousekeeping,
  aiEnabled,
  onOpenWalkIn,
  onOpenFolio,
  onSelectArrivalsTab,
}: PmsSidebarPanelsProps) {
  const openBalance = Number(kpis.openGuestLedgerBalance || 0);
  const insights = buildOperationalInsights(readiness, movements, openBalance, currency);

  // Real ADR from currently checked-in stays (only when occupied > 0)
  const occupiedAdr =
    movements.inHouse.length > 0
      ? movements.inHouse.reduce((sum, r) => sum + Number(r.nightlyRate || 0), 0) /
        movements.inHouse.length
      : 0;

  const openAiDrawer = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open-ai-assistant'));
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Quick Actions */}
      <section className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B] mb-3">
          Quick Actions
        </h2>
        <div className="grid grid-cols-2 gap-2">
          {canReservations && (
            <Link
              href="/dashboard/pms/reservations"
              className="flex items-center gap-2 p-2.5 rounded-xl border border-[#E2E8F0] hover:border-[#00C48C] hover:bg-[#ECFDF5]/40 text-xs font-bold text-[#0F172A] transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#00C48C] shrink-0" />
              <span className="truncate">New Booking</span>
            </Link>
          )}
          {canFrontDesk && (
            <button
              type="button"
              onClick={onOpenWalkIn}
              className="flex items-center gap-2 p-2.5 rounded-xl border border-[#E2E8F0] hover:border-[#00C48C] hover:bg-[#ECFDF5]/40 text-xs font-bold text-[#0F172A] transition-colors text-left"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#00C48C] shrink-0" />
              <span className="truncate">Walk-In</span>
            </button>
          )}
          {canFrontDesk && (
            <Link
              href="/dashboard/pms/front-desk"
              className="flex items-center gap-2 p-2.5 rounded-xl border border-[#E2E8F0] hover:border-[#00C48C] hover:bg-[#ECFDF5]/40 text-xs font-bold text-[#0F172A] transition-colors"
            >
              <Key className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
              <span className="truncate">Open Folios</span>
            </Link>
          )}
          {canHousekeeping && (
            <Link
              href="/dashboard/pms/housekeeping"
              className="flex items-center gap-2 p-2.5 rounded-xl border border-[#E2E8F0] hover:border-[#00C48C] hover:bg-[#ECFDF5]/40 text-xs font-bold text-[#0F172A] transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="truncate">Housekeeping</span>
            </Link>
          )}
          {canManageRooms && (
            <Link
              href="/dashboard/pms/rooms"
              className="flex items-center gap-2 p-2.5 rounded-xl border border-[#E2E8F0] hover:border-[#00C48C] hover:bg-[#ECFDF5]/40 text-xs font-bold text-[#0F172A] transition-colors"
            >
              <BedDouble className="w-3.5 h-3.5 text-violet-600 shrink-0" />
              <span className="truncate">Room Board</span>
            </Link>
          )}
          {canFrontDesk && (
            <Link
              href="/dashboard/pms/front-desk?tab=DAILY_SHEET"
              className="flex items-center gap-2 p-2.5 rounded-xl border border-[#E2E8F0] hover:border-[#00C48C] hover:bg-[#ECFDF5]/40 text-xs font-bold text-[#0F172A] transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#475569] shrink-0" />
              <span className="truncate">Daily Sheet</span>
            </Link>
          )}
        </div>
      </section>

      {/* 2. In-House Guest Activity */}
      <section className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-[#F1F5F9] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#00C48C]" />
            <h2 className="text-sm font-bold text-[#0F172A]">In-House Activity</h2>
            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#065F46]">
              {movements.inHouse.length}
            </span>
          </div>
          {canFrontDesk && (
            <Link
              href="/dashboard/pms/front-desk"
              className="text-[11px] font-bold text-[#00C48C] hover:underline"
            >
              View All
            </Link>
          )}
        </div>

        <div className="p-3">
          {movements.inHouse.length === 0 ? (
            <div className="py-5 px-3 text-center">
              <p className="text-xs font-bold text-[#334155]">No guests currently in-house</p>
              <p className="text-[11px] text-[#94A3B8] mt-1">
                Check in an arrival or register a walk-in guest to open a folio.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onSelectArrivalsTab}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#00C48C] text-[11px] font-bold text-[#334155]"
                >
                  Today&apos;s Arrivals
                </button>
                {canReservations && (
                  <Link
                    href="/dashboard/pms/reservations"
                    className="px-2.5 py-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[11px] font-bold text-[#065F46] inline-flex items-center gap-1"
                  >
                    <CalendarCheck className="w-3 h-3" />
                    <span>New Booking</span>
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
              {movements.inHouse.slice(0, 8).map((res: FrontDeskReservation) => {
                const isDepartingToday = res.checkOutDate === todayDate;
                const isOverdue = res.checkOutDate < todayDate;
                const balanceDue = Number(res.folio?.balanceDue || 0);
                const isVip = res.guest?.vipLevel && res.guest.vipLevel !== 'STANDARD';

                return (
                  <div
                    key={res.id}
                    className="p-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 hover:bg-[#F8FAFC] flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#0F172A] text-white shrink-0">
                          #{res.room?.roomNumber || '—'}
                        </span>
                        <span className="text-xs font-bold text-[#0F172A] truncate">
                          {res.guest?.fullName}
                        </span>
                        {isVip && (
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500 shrink-0" />
                        )}
                        {res.specialRequests && (
                          <span title={res.specialRequests}>
                            <MessageSquare className="w-3 h-3 text-sky-600 shrink-0" />
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[10.5px] text-[#64748B]">
                        <span
                          className={
                            isOverdue
                              ? 'text-rose-600 font-bold'
                              : isDepartingToday
                              ? 'text-amber-700 font-bold'
                              : ''
                          }
                        >
                          Out: {res.checkOutDate}
                        </span>
                        {canFrontDesk && res.folio && (
                          <span
                            className={`font-mono font-bold ${
                              balanceDue > 0.01 ? 'text-amber-700' : 'text-[#059669]'
                            }`}
                          >
                            {balanceDue > 0.01
                              ? formatMoney(balanceDue, currency)
                              : 'Settled'}
                          </span>
                        )}
                      </div>
                    </div>

                    {canFrontDesk && res.folio && (
                      <button
                        type="button"
                        onClick={() => onOpenFolio(res.id)}
                        className="text-[11px] font-bold text-[#00C48C] hover:underline shrink-0"
                      >
                        Folio →
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 3. AI Operational Insights (integrates with existing AiAssistantDrawer) */}
      {aiEnabled && (
        <section className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs p-4">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-1.5">
              <div className="w-6 h-6 rounded-lg overflow-hidden border border-[#00C48C]/40 bg-[#ECFDF5] shrink-0">
                <img
                  src="/deca-ai-avatar.jpg"
                  alt="Deca AI"
                  className="w-full h-full object-cover"
                />
              </div>
              <h2 className="text-xs font-bold text-[#0F172A]">Operational Insights</h2>
            </div>
            <span className="text-[9.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#64748B]">
              Deca AI
            </span>
          </div>

          <ul className="space-y-1.5 text-[11.5px] text-[#475569] leading-snug">
            {insights.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#00C48C] mt-1.5 shrink-0" />
                <span>{line}</span>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={openAiDrawer}
            className="mt-3 w-full py-2 px-3 rounded-xl border border-[#CBD5E1] hover:border-[#00C48C] bg-[#F8FAFC] hover:bg-[#ECFDF5]/40 text-xs font-bold text-[#0F172A] flex items-center justify-center gap-1.5 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#00C48C]" />
            <span>Ask Deca AI</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </section>
      )}

      {/* 4. Secondary Operational Performance (only real backend numbers, permission-aware) */}
      {canFrontDesk && (
        <section className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs p-4">
          <div className="flex items-center gap-1.5 mb-3">
            <Wallet className="w-3.5 h-3.5 text-[#64748B]" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
              Today&apos;s Ledger Snapshot
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#F1F5F9]">
              <span className="text-[10px] font-semibold text-[#64748B]">Charges Today</span>
              <div className="font-mono font-extrabold text-[#0F172A] mt-0.5">
                {formatMoney(kpis.todayChargesTotal || 0, currency)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#F1F5F9]">
              <span className="text-[10px] font-semibold text-[#64748B]">Collected Today</span>
              <div className="font-mono font-extrabold text-[#059669] mt-0.5">
                {formatMoney(kpis.todayPaymentsTotal || 0, currency)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#F1F5F9]">
              <span className="text-[10px] font-semibold text-[#64748B]">Open Ledger</span>
              <div className="font-mono font-extrabold text-amber-700 mt-0.5">
                {formatMoney(openBalance, currency)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#F1F5F9]">
              <span className="text-[10px] font-semibold text-[#64748B]">In-House ADR</span>
              <div className="font-mono font-extrabold text-[#0F172A] mt-0.5">
                {occupiedAdr > 0 ? formatMoney(occupiedAdr, currency) : '—'}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
