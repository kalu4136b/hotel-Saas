'use client';

import React from 'react';
import Link from 'next/link';
import {
  Building2,
  Calendar,
  RefreshCw,
  Key,
  UserPlus,
  Plus,
  Clock,
  Wifi,
} from 'lucide-react';
import { PropertySummary } from '../front-desk/components/frontDeskUtils';

interface PmsOperationalHeaderProps {
  property: PropertySummary | null;
  todayDate: string;
  lastSyncedAt: Date | null;
  loading: boolean;
  canFrontDesk: boolean;
  canReservations: boolean;
  onRefresh: () => void;
  onOpenWalkIn: () => void;
}

export default function PmsOperationalHeader({
  property,
  todayDate,
  lastSyncedAt,
  loading,
  canFrontDesk,
  canReservations,
  onRefresh,
  onOpenWalkIn,
}: PmsOperationalHeaderProps) {
  const formattedDate = React.useMemo(() => {
    try {
      const d = todayDate ? new Date(`${todayDate}T12:00:00`) : new Date();
      return d.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return todayDate || '';
    }
  }, [todayDate]);

  const syncedLabel = lastSyncedAt
    ? lastSyncedAt.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Syncing...';

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
      <div className="h-1 bg-[#00C48C]" />
      <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Property & Live Context */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#64748B]">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0] font-bold">
              <Building2 className="w-3 h-3 text-[#00C48C]" />
              <span>PMS Front Desk Command</span>
            </span>
            {property?.code && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569] font-bold">
                {property.code}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-[#059669]">
              <Wifi className="w-3 h-3" />
              <span>Live</span>
            </span>
            <span className="hidden sm:inline text-[#CBD5E1]">|</span>
            <span className="inline-flex items-center gap-1 text-[#64748B]">
              <Clock className="w-3 h-3" />
              <span>Updated {syncedLabel}</span>
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] tracking-tight truncate">
              {property?.name || 'Property Operations'}
            </h1>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569]">
              <Calendar className="w-3.5 h-3.5 text-[#00C48C]" />
              <span>{formattedDate}</span>
              {property?.timezone && (
                <span className="text-[11px] font-mono text-[#94A3B8]">
                  ({property.timezone})
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Right: Primary Operational Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] text-xs font-bold transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {canReservations && (
            <Link
              href="/dashboard/pms/reservations"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F172A] text-xs font-bold transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#00C48C]" />
              <span>New Reservation</span>
            </Link>
          )}

          {canFrontDesk && (
            <button
              type="button"
              onClick={onOpenWalkIn}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#00C48C]" />
              <span>Walk-In Check-In</span>
            </button>
          )}

          {canFrontDesk && (
            <Link
              href="/dashboard/pms/front-desk"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold transition-colors shadow-xs"
            >
              <Key className="w-3.5 h-3.5" />
              <span>Front Desk Folios</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
