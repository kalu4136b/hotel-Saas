'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { pmsApi } from '@/lib/api';
import { printA4Document } from '@/lib/print';
import {
  Coins,
  RefreshCw,
  Printer,
  CheckCircle2,
  Clock,
  Search,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { formatMoney, formatDateTime, getErrorMessage } from './frontDeskUtils';

interface CommissionItem {
  id: string;
  reservationNumber: string;
  guestName: string;
  roomNumbers: string[];
  roomTypeName: string;
  checkInDate: string;
  checkOutDate: string;
  stayStatus: string;
  totalLodging: number;
  hasCommission: boolean;
  commissionAmount: number;
  commissionStatus: 'NONE' | 'PENDING' | 'PAID';
  commissionPaidAt?: string | null;
  commissionNotes?: string | null;
  createdAt: string;
}

interface CommissionLedgerData {
  property: { id: string; name: string; currency: string } | null;
  summary: {
    totalBookings: number;
    totalAmount: number;
    pendingAmount: number;
    paidAmount: number;
    pendingCount: number;
    paidCount: number;
  };
  items: CommissionItem[];
}

interface CommissionsTabProps {
  fallbackCurrency?: string;
  onFeedback: (type: 'success' | 'error', text: string) => void;
  onReloadOverview: () => Promise<void>;
}

export default function CommissionsTab({
  fallbackCurrency = 'LKR',
  onFeedback,
  onReloadOverview,
}: CommissionsTabProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<CommissionLedgerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'PAID'>('ALL');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const loadCommissions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await pmsApi.getCommissions({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        status: statusFilter,
        search: search.trim() || undefined,
      });
      setData(res);
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Failed to load commissions'));
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, statusFilter, search, onFeedback]);

  useEffect(() => {
    void loadCommissions();
  }, [loadCommissions]);

  const currency = data?.property?.currency || fallbackCurrency || 'LKR';
  const summary = data?.summary || {
    totalBookings: 0,
    totalAmount: 0,
    pendingAmount: 0,
    paidAmount: 0,
    pendingCount: 0,
    paidCount: 0,
  };
  const items = data?.items || [];

  const handleTogglePaid = async (item: CommissionItem) => {
    const nextStatus = item.commissionStatus === 'PAID' ? 'PENDING' : 'PAID';
    setUpdatingId(item.id);
    try {
      await pmsApi.updateReservationCommission(item.id, {
        commissionStatus: nextStatus,
      });
      await Promise.all([loadCommissions(), onReloadOverview()]);
      onFeedback(
        'success',
        `Commission for #${item.reservationNumber} marked ${nextStatus}.`,
      );
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Failed to update commission status'));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleStartEdit = (item: CommissionItem) => {
    setEditingId(item.id);
    setEditAmount(String(item.commissionAmount ?? 500));
    setEditNotes(item.commissionNotes || '');
  };

  const handleSaveEdit = async (item: CommissionItem) => {
    const parsed = Number(editAmount);
    if (isNaN(parsed) || parsed < 0) {
      onFeedback('error', 'Commission amount must be a valid non-negative number.');
      return;
    }
    setUpdatingId(item.id);
    try {
      await pmsApi.updateReservationCommission(item.id, {
        hasCommission: true,
        commissionAmount: parsed,
        commissionNotes: editNotes,
      });
      setEditingId(null);
      await Promise.all([loadCommissions(), onReloadOverview()]);
      onFeedback('success', `Commission updated for #${item.reservationNumber}.`);
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Failed to update commission'));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filters & Print Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-[#E2E8F0] shadow-xs flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Booking #, guest, room, note..."
              className="w-full pl-8 pr-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs focus:bg-white focus:outline-none focus:border-[#00C48C]"
            />
          </div>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
            title="From Check-In Date"
          />
          <span className="text-xs text-[#94A3B8]">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
            title="To Check-In Date"
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'PAID')}
            className="px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-semibold text-[#334155]"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending Only</option>
            <option value="PAID">Paid Only</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCommissions()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-bold text-[#334155]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00C48C]' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void printA4Document(printRef.current, {
                title: 'Booking Commissions Payout Sheet',
                propertyName: data?.property?.name,
                showHeader: false,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Payout Sheet</span>
          </button>
        </div>
      </div>

      {/* Printable Ledger Body */}
      <div ref={printRef} className="space-y-4">
        <div className="hidden print:block pb-3 border-b border-[#E2E8F0]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#00C48C]">
            {data?.property?.name || 'Hotel Property'} · Internal Payout Report
          </div>
          <h2 className="text-lg font-extrabold text-[#0F172A]">
            Booking Commissions Summary
          </h2>
          <div className="text-xs text-[#64748B]">
            {startDate || endDate
              ? `Period: ${startDate || 'Start'} to ${endDate || 'Present'}`
              : 'All Recorded Commission Bookings'}
          </div>
        </div>

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">
              Commission Bookings
            </div>
            <div className="text-2xl font-extrabold font-mono text-[#0F172A] mt-1">
              {summary.totalBookings}
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5">
              {summary.pendingCount} pending · {summary.paidCount} paid
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">
              Total Commission
            </div>
            <div className="text-xl font-extrabold font-mono text-[#0F172A] mt-1">
              {formatMoney(summary.totalAmount, currency)}
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5">Internal payout total</div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-amber-200 shadow-xs">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-amber-700">
              Pending Payout
            </div>
            <div className="text-xl font-extrabold font-mono text-amber-700 mt-1">
              {formatMoney(summary.pendingAmount, currency)}
            </div>
            <div className="text-[11px] text-amber-700/80 mt-0.5">
              {summary.pendingCount} awaiting payout
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#A7F3D0] shadow-xs">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#065F46]">
              Paid Out
            </div>
            <div className="text-xl font-extrabold font-mono text-[#00C48C] mt-1">
              {formatMoney(summary.paidAmount, currency)}
            </div>
            <div className="text-[11px] text-[#065F46]/80 mt-0.5">
              {summary.paidCount} settled
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B] uppercase font-bold text-[10px] tracking-wider border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-4 py-3">Booking #</th>
                  <th className="px-4 py-3">Guest & Room</th>
                  <th className="px-4 py-3">Stay Date</th>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-4 py-3 text-right">Commission</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] font-medium text-[#334155]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#94A3B8]">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-1.5 text-[#00C48C]" />
                      Loading commissions...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-[#94A3B8]">
                      <Coins className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      No booking commissions recorded for this filter.
                    </td>
                  </tr>
                ) : (
                  items.map((item) => {
                    const isPaid = item.commissionStatus === 'PAID';
                    const isEditing = editingId === item.id;
                    return (
                      <tr key={item.id} className="hover:bg-[#F8FAFC] transition">
                        <td className="px-4 py-3 font-mono font-bold text-[#0F172A]">
                          #{item.reservationNumber}
                          <div className="text-[10px] font-normal text-[#64748B]">
                            {item.stayStatus}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#0F172A]">{item.guestName}</div>
                          <div className="text-[10.5px] text-[#64748B]">
                            {item.roomNumbers.length > 0
                              ? item.roomNumbers.map((n) => `#${n}`).join(', ')
                              : 'Unassigned'}{' '}
                            · {item.roomTypeName}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#0F172A]">
                          {item.checkInDate} → {item.checkOutDate}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-[#64748B]">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                              placeholder="Optional note..."
                              className="w-full px-2 py-1 bg-white border border-[#CBD5E1] rounded-lg text-xs"
                            />
                          ) : (
                            item.commissionNotes || '—'
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-extrabold text-[#0F172A]">
                          {isEditing ? (
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              className="w-28 px-2 py-1 bg-white border border-[#00C48C] rounded-lg text-xs font-mono font-bold text-right"
                            />
                          ) : (
                            formatMoney(item.commissionAmount, currency)
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              isPaid
                                ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {isPaid ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>{item.commissionStatus}</span>
                          </span>
                          {isPaid && item.commissionPaidAt && (
                            <div className="text-[9.5px] font-mono text-[#94A3B8] mt-0.5">
                              {formatDateTime(item.commissionPaidAt)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right print:hidden">
                          <div className="inline-flex items-center gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={updatingId === item.id}
                                  onClick={() => void handleSaveEdit(item)}
                                  className="p-1.5 rounded-lg bg-[#00C48C] text-white hover:bg-[#00B07D]"
                                  title="Save"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="p-1.5 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#F8FAFC]"
                                  title="Cancel"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(item)}
                                  className="p-1.5 rounded-lg border border-[#E2E8F0] text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]"
                                  title="Edit amount"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={updatingId === item.id}
                                  onClick={() => void handleTogglePaid(item)}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition disabled:opacity-50 ${
                                    isPaid
                                      ? 'border border-[#CBD5E1] bg-white text-[#64748B] hover:bg-[#F8FAFC]'
                                      : 'bg-[#00C48C] hover:bg-[#00B07D] text-white shadow-2xs'
                                  }`}
                                >
                                  {isPaid ? 'Set Pending' : 'Mark Paid'}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
