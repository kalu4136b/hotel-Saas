'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { pmsApi } from '@/lib/api';
import { printA4Document } from '@/lib/print';
import {
  Calendar,
  Printer,
  RefreshCw,
  FileSpreadsheet,
  BedDouble,
  DoorOpen,
  LogOut,
  Users,
  Wallet,
  Sparkles,
  Receipt,
  AlertTriangle,
} from 'lucide-react';
import {
  DailyInformationSheet,
  formatMoney,
  formatTimeOnly,
  exportDailySheetToCsv,
  getErrorMessage,
} from './frontDeskUtils';

interface DailyInfoSheetTabProps {
  defaultDate?: string;
  onOpenFolio: (reservationId: string) => void;
}

export default function DailyInfoSheetTab({
  defaultDate,
  onOpenFolio,
}: DailyInfoSheetTabProps) {
  const [selectedDate, setSelectedDate] = useState<string>(
    defaultDate || new Date().toISOString().split('T')[0],
  );
  const [sheet, setSheet] = useState<DailyInformationSheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const sheetPrintRef = useRef<HTMLDivElement>(null);

  const fetchAndSetSheet = useCallback(async (dateToLoad?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data: DailyInformationSheet = await pmsApi.getDailyInformationSheet(dateToLoad);
      setSheet(data);
      if (data?.reportDate && !dateToLoad) {
        setSelectedDate(data.reportDate);
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to load Daily Information Sheet'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data: DailyInformationSheet = await pmsApi.getDailyInformationSheet(defaultDate);
        if (!cancelled) {
          setSheet(data);
          if (data?.reportDate && !defaultDate) {
            setSelectedDate(data.reportDate);
          }
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to load Daily Information Sheet'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [defaultDate]);

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    void fetchAndSetSheet(nextDate);
  };

  const currency = sheet?.property?.currency || 'LKR';
  const summary = sheet?.summary || {};
  const sections = sheet?.sections;

  return (
    <div className="space-y-5">
      {/* Control Toolbar (Hidden when printing) */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#00C48C]" />
            <span className="text-xs font-bold text-[#0F172A]">Sheet Date:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#00C48C]"
            />
          </div>
          <button
            type="button"
            onClick={() => void fetchAndSetSheet(selectedDate)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-bold text-[#334155]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00C48C]' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => exportDailySheetToCsv(sheet)}
            disabled={!sheet || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold shadow-xs disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export CSV (Excel)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void printA4Document(sheetPrintRef.current, {
                title: `Daily Front Desk Information Sheet — ${sheet?.reportDate || selectedDate}`,
                propertyName: sheet?.property?.name,
                showHeader: false,
              })
            }
            disabled={!sheet || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F172A] text-xs font-bold shadow-2xs disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {loading && !sheet ? (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-16 text-center text-xs text-[#64748B]">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-[#00C48C]" />
          Compiling hotel daily information sheet...
        </div>
      ) : sheet ? (
        <div ref={sheetPrintRef} className="printable-statement space-y-5 bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-xs print:border-none print:shadow-none print:p-0">
          {/* Masthead */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#00C48C]">
                Daily Front Desk & Night Audit Information Sheet
              </div>
              <h2 className="text-xl font-extrabold text-[#0F172A] mt-0.5">
                {sheet.property?.name || 'Hotel Property'}
              </h2>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                {[sheet.property?.address, sheet.property?.phone, sheet.property?.email]
                  .filter(Boolean)
                  .join(' · ') || 'Front Office Operational Report'}
              </p>
            </div>
            <div className="sm:text-right text-xs">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0] font-mono font-bold">
                Report Date: {sheet.reportDate}
              </div>
              <div className="text-[10.5px] text-[#64748B] mt-1 font-mono">
                Generated: {new Date(sheet.generatedAt).toLocaleString('en-LK')}
              </div>
              <div className="text-[10.5px] text-[#64748B] font-mono">
                Currency: {currency} · Tax: {sheet.property?.defaultTaxRate ?? 10}% · Svc:{' '}
                {sheet.property?.serviceChargeRate ?? 0}%
              </div>
            </div>
          </div>

          {/* Executive KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-[#64748B]">
                <span>Occupancy & Rooms</span>
                <BedDouble className="w-3.5 h-3.5 text-[#00C48C]" />
              </div>
              <div className="text-xl font-extrabold font-mono text-[#0F172A] mt-1">
                {summary.occupancyRate ?? 0}%{' '}
                <span className="text-xs font-semibold text-[#64748B]">
                  ({summary.occupiedRooms ?? 0}/{summary.totalRooms ?? 0})
                </span>
              </div>
              <div className="text-[10.5px] text-[#64748B] mt-1">
                {summary.availableReadyRooms ?? 0} Clean Ready ·{' '}
                {(summary.dirtyRooms ?? 0) + (summary.inCleaningRooms ?? 0)} Dirty ·{' '}
                {summary.maintenanceRooms ?? 0} OOO
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-[#64748B]">
                <span>Guest Movements</span>
                <Users className="w-3.5 h-3.5 text-blue-600" />
              </div>
              <div className="text-xl font-extrabold font-mono text-[#0F172A] mt-1">
                {summary.inHouseRoomsCount ?? 0} In-House
              </div>
              <div className="text-[10.5px] text-[#64748B] mt-1">
                {summary.inHouseAdults ?? 0} Adults, {summary.inHouseChildren ?? 0} Kids · Arr:{' '}
                {summary.expectedArrivalsCount ?? 0} · Dep: {summary.expectedDeparturesCount ?? 0}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-[#64748B]">
                <span>Net Charges Posted</span>
                <Receipt className="w-3.5 h-3.5 text-purple-600" />
              </div>
              <div className="text-xl font-extrabold font-mono text-[#0F172A] mt-1">
                {formatMoney(summary.totalChargesPostedToday, currency)}
              </div>
              <div className="text-[10.5px] text-[#64748B] mt-1 font-mono">
                ADR: {formatMoney(summary.adr, currency)} · RevPAR:{' '}
                {formatMoney(summary.revPar, currency)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-[#64748B]">
                <span>Net Collections & Ledger</span>
                <Wallet className="w-3.5 h-3.5 text-[#00C48C]" />
              </div>
              <div className="text-xl font-extrabold font-mono text-[#00C48C] mt-1">
                {formatMoney(summary.netCollectionsToday, currency)}
              </div>
              <div className="text-[10.5px] text-[#64748B] mt-1 font-mono">
                Open Ledger: {formatMoney(summary.openGuestLedgerBalance, currency)}
              </div>
            </div>
          </div>

          {/* Financial Breakdown Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-bold text-[#0F172A]">
                Charges & Revenue Breakdown ({sheet.reportDate})
              </div>
              <div className="p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Lodging, Tax & Service Charge</span>
                  <span className="font-mono font-bold text-[#0F172A]">
                    {formatMoney(summary.lodgingAndTaxPostedToday, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Restaurant & Bar POS Transfers</span>
                  <span className="font-mono font-bold text-[#0F172A]">
                    {formatMoney(summary.posChargesPostedToday, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">In-Room Extras (Minibar, Laundry, Other)</span>
                  <span className="font-mono font-bold text-[#0F172A]">
                    {formatMoney(summary.inRoomExtrasPostedToday, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Discounts & Void Reversals</span>
                  <span className="font-mono font-bold text-rose-600">
                    {formatMoney(summary.discountsAndVoidsToday, currency)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#F1F5F9] flex justify-between font-bold">
                  <span className="text-[#0F172A]">Total Net Folio Charges</span>
                  <span className="font-mono text-[#0F172A]">
                    {formatMoney(summary.totalChargesPostedToday, currency)}
                  </span>
                </div>
              </div>
            </div>

            <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-bold text-[#0F172A]">
                Collections by Payment Method ({sheet.reportDate})
              </div>
              <div className="p-3.5 space-y-2 text-xs">
                {(sheet.paymentBreakdown || []).length === 0 ? (
                  <div className="text-center text-[#94A3B8] py-4">
                    No folio payments recorded on {sheet.reportDate}.
                  </div>
                ) : (
                  sheet.paymentBreakdown.map((pm) => (
                    <div key={pm.paymentMethod} className="flex justify-between">
                      <span className="text-[#334155] font-semibold">
                        {pm.paymentMethod}{' '}
                        <span className="text-[#94A3B8] font-normal">({pm.count} txn)</span>
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          Number(pm.total) < 0 ? 'text-rose-600' : 'text-[#00C48C]'
                        }`}
                      >
                        {formatMoney(pm.total, currency)}
                      </span>
                    </div>
                  ))
                )}
                <div className="pt-2 border-t border-[#F1F5F9] flex justify-between font-bold">
                  <span className="text-[#0F172A]">Net Cash & Card Collected</span>
                  <span className="font-mono text-[#00C48C]">
                    {formatMoney(summary.netCollectionsToday, currency)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Expected Arrivals */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                <DoorOpen className="w-3.5 h-3.5 text-[#00C48C]" />
                <span>
                  Arrivals Schedule ({(sections?.arrivals || []).length}) · Pending:{' '}
                  {summary.pendingArrivalsCount ?? 0} · Checked-In:{' '}
                  {summary.checkedInTodayCount ?? 0}
                </span>
              </h3>
              {(summary.overdueArrivalsCount ?? 0) > 0 && (
                <span className="text-[10.5px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  +{summary.overdueArrivalsCount} Overdue Prior Arrival(s)
                </span>
              )}
            </div>
            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[10px] uppercase font-bold text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-3 py-2">Booking #</th>
                    <th className="px-3 py-2">Guest</th>
                    <th className="px-3 py-2">Tier / Room</th>
                    <th className="px-3 py-2">Nts / Pax</th>
                    <th className="px-3 py-2">Source</th>
                    <th className="px-3 py-2 text-right">Deposit</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {(sections?.arrivals || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-[#94A3B8]">
                        No arrivals scheduled for {sheet.reportDate}.
                      </td>
                    </tr>
                  ) : (
                    (sections?.arrivals || []).map((a) => (
                      <tr key={a.reservationId}>
                        <td className="px-3 py-2 font-mono font-bold text-[#0F172A]">
                          #{a.reservationNumber}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-bold text-[#0F172A]">{a.guestName}</div>
                          <div className="text-[10px] text-[#64748B]">
                            {a.phone || a.nationality || '—'}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          {a.roomType} · <strong>{a.roomNumber}</strong>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {a.nightsCount}nt ({a.adultsCount}A/{a.childrenCount}C)
                        </td>
                        <td className="px-3 py-2 text-[11px]">{a.source}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-[#00C48C]">
                          {formatMoney(a.depositPaid, currency)}
                        </td>
                        <td className="px-3 py-2">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#F1F5F9] text-[#334155]">
                            {a.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Expected Departures */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5 mb-2">
              <LogOut className="w-3.5 h-3.5 text-rose-600" />
              <span>
                Departures & Overdue Check-Outs ({(sections?.departures || []).length})
              </span>
            </h3>
            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[10px] uppercase font-bold text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-3 py-2">Room</th>
                    <th className="px-3 py-2">Guest</th>
                    <th className="px-3 py-2">Folio / Ref</th>
                    <th className="px-3 py-2">Out Date</th>
                    <th className="px-3 py-2 text-right">Charges</th>
                    <th className="px-3 py-2 text-right">Paid</th>
                    <th className="px-3 py-2 text-right">Balance Due</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {(sections?.departures || []).length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-4 text-center text-[#94A3B8]">
                        No departures scheduled for {sheet.reportDate}.
                      </td>
                    </tr>
                  ) : (
                    (sections?.departures || []).map((d) => (
                      <tr key={d.reservationId}>
                        <td className="px-3 py-2 font-mono font-bold text-[#0F172A]">
                          #{d.roomNumber}
                        </td>
                        <td className="px-3 py-2 font-bold text-[#0F172A]">{d.guestName}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          <button
                            type="button"
                            onClick={() => onOpenFolio(d.reservationId)}
                            className="text-[#00C48C] hover:underline font-bold print:no-underline print:text-[#0F172A]"
                          >
                            {d.folioNumber}
                          </button>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {d.checkOutDate}
                          {d.isOverdue && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9.5px] font-bold">
                              OVERDUE
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {formatMoney(d.totalCharges, currency)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#00C48C]">
                          {formatMoney(d.totalPayments, currency)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-bold ${
                            Number(d.balanceDue) > 0.05 ? 'text-rose-600' : 'text-[#00C48C]'
                          }`}
                        >
                          {formatMoney(d.balanceDue, currency)}
                        </td>
                        <td className="px-3 py-2 text-[10.5px] font-bold">{d.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* In-House Guest Register */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5 mb-2">
              <Users className="w-3.5 h-3.5 text-purple-600" />
              <span>In-House Guest Register ({(sections?.inHouse || []).length} Rooms)</span>
            </h3>
            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[10px] uppercase font-bold text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-3 py-2">Room</th>
                    <th className="px-3 py-2">Guest</th>
                    <th className="px-3 py-2">Tier</th>
                    <th className="px-3 py-2">Pax</th>
                    <th className="px-3 py-2">Stay Dates</th>
                    <th className="px-3 py-2 text-right">Rate / Nt</th>
                    <th className="px-3 py-2 text-right">Balance Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {(sections?.inHouse || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-[#94A3B8]">
                        No in-house guests recorded for {sheet.reportDate}.
                      </td>
                    </tr>
                  ) : (
                    (sections?.inHouse || []).map((g) => (
                      <tr key={g.reservationId}>
                        <td className="px-3 py-2 font-mono font-bold text-[#0F172A]">
                          #{g.roomNumber}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => onOpenFolio(g.reservationId)}
                            className="font-bold text-[#0F172A] hover:text-[#00C48C] text-left"
                          >
                            {g.guestName}
                          </button>
                          <div className="text-[10px] text-[#64748B]">
                            {g.folioNumber} {g.phone ? `· ${g.phone}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-[#475569]">{g.roomType}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {g.adultsCount}A/{g.childrenCount}C
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {g.checkInDate} → {g.checkOutDate}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {formatMoney(g.nightlyRate, currency)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-bold ${
                            Number(g.balanceDue) > 0.05 ? 'text-rose-600' : 'text-[#00C48C]'
                          }`}
                        >
                          {formatMoney(g.balanceDue, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Today's Folio Transactions */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5 mb-2">
              <Receipt className="w-3.5 h-3.5 text-[#0F172A]" />
              <span>
                Daily Folio Postings & Settlements ({(sections?.transactionsToday || []).length})
              </span>
            </h3>
            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[10px] uppercase font-bold text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Room / Folio</th>
                    <th className="px-3 py-2">Guest</th>
                    <th className="px-3 py-2">Description</th>
                    <th className="px-3 py-2">Ref / Receipt</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {(sections?.transactionsToday || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-[#94A3B8]">
                        No folio charges or payments posted on {sheet.reportDate}.
                      </td>
                    </tr>
                  ) : (
                    (sections?.transactionsToday || []).map((t) => (
                      <tr key={`${t.entryType}-${t.id}`}>
                        <td className="px-3 py-2 font-mono text-[10.5px] text-[#64748B]">
                          {formatTimeOnly(t.timestamp)}
                        </td>
                        <td className="px-3 py-2 font-mono text-[10px] font-bold">
                          <span
                            className={`px-1.5 py-0.5 rounded ${
                              t.entryType === 'PAYMENT'
                                ? 'bg-[#ECFDF5] text-[#065F46]'
                                : t.entryType === 'REFUND' ||
                                  t.entryType === 'VOID' ||
                                  t.entryType === 'DISCOUNT'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-[#F1F5F9] text-[#0F172A]'
                            }`}
                          >
                            {t.entryType}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          #{t.roomNumber} · {t.folioNumber}
                        </td>
                        <td className="px-3 py-2 font-semibold">{t.guestName}</td>
                        <td className="px-3 py-2">{t.description}</td>
                        <td className="px-3 py-2 font-mono text-[10.5px] text-[#64748B]">
                          {t.reference}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-bold ${
                            t.entryType === 'PAYMENT'
                              ? 'text-[#00C48C]'
                              : Number(t.amount) < 0
                              ? 'text-rose-600'
                              : 'text-[#0F172A]'
                          }`}
                        >
                          {formatMoney(t.amount, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Housekeeping & Maintenance Exceptions */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5 mb-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>
                Housekeeping & Maintenance Room Exceptions ({(sections?.roomExceptions || []).length})
              </span>
            </h3>
            <div className="border border-[#E2E8F0] rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[10px] uppercase font-bold text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-3 py-2">Room #</th>
                    <th className="px-3 py-2">Floor</th>
                    <th className="px-3 py-2">Room Type</th>
                    <th className="px-3 py-2">Occupancy</th>
                    <th className="px-3 py-2">Cleanliness</th>
                    <th className="px-3 py-2">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {(sections?.roomExceptions || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-[#00C48C] font-semibold">
                        All rooms are CLEAN / INSPECTED and operational.
                      </td>
                    </tr>
                  ) : (
                    (sections?.roomExceptions || []).map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 font-mono font-bold text-[#0F172A]">
                          #{r.roomNumber}
                        </td>
                        <td className="px-3 py-2 font-mono">{r.floor}</td>
                        <td className="px-3 py-2">{r.roomType}</td>
                        <td className="px-3 py-2 font-bold text-[10.5px]">{r.occupancyStatus}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-bold text-[10px]">
                            <AlertTriangle className="w-3 h-3" />
                            {r.cleanlinessStatus}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[#64748B]">{r.notes || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Print Sign-Off Footer */}
          <div className="hidden print:grid grid-cols-3 gap-8 pt-8 mt-6 border-t border-[#E2E8F0] text-xs text-[#475569]">
            <div>
              <div className="border-b border-dashed border-[#94A3B8] pb-6 mb-1" />
              <div>Prepared By (Front Desk)</div>
            </div>
            <div>
              <div className="border-b border-dashed border-[#94A3B8] pb-6 mb-1" />
              <div>Night Auditor / Accounts</div>
            </div>
            <div>
              <div className="border-b border-dashed border-[#94A3B8] pb-6 mb-1" />
              <div>Duty / General Manager</div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
