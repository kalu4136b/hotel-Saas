'use client';

import React, { useState, useEffect } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { pmsApi } from '@/lib/api';
import { useTenantModule } from '@/lib/useTenantModule';
import AdditionalGuestIdsSection, {
  AdditionalGuestIdEntry,
} from '../front-desk/components/AdditionalGuestIdsSection';
import BookingCommissionSection from '../front-desk/components/BookingCommissionSection';
import {
  formatStayDuration,
  formatStayWindow,
  formatTime12h,
  getReservationRoomNumbers,
  getReservationRoomsCount,
} from '../front-desk/components/frontDeskUtils';
import {
  CalendarCheck,
  Plus,
  Trash2,
  BedDouble,
  Search,
  Filter,
  RefreshCw,
  Key,
  DoorOpen,
  DollarSign,
  User,
  Clock,
  CheckCircle2,
  X,
  CreditCard,
  Luggage,
} from 'lucide-react';
import Link from 'next/link';

export default function ReservationsPage() {
  const [reservations, setReservations] = useState<any[]>([]);
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [availableRooms, setAvailableRooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT'>('ALL');

  // New Booking Modal State
  const isSimplifiedGuestMode = useTenantModule('pms_simplified_guest_ids');
  const isCommissionEnabled = useTenantModule('pms_referral_commissions');
  const [newBookingModalOpen, setNewBookingModalOpen] = useState(false);
  const [creatingBooking, setCreatingBooking] = useState(false);
  const [hasCommission, setHasCommission] = useState(false);
  const [commissionAmount, setCommissionAmount] = useState('500');
  const [commissionPaidNow, setCommissionPaidNow] = useState(false);
  const [commissionNotes, setCommissionNotes] = useState('');
  const [additionalGuestIds, setAdditionalGuestIds] = useState<
    AdditionalGuestIdEntry[]
  >([]);
  const [bookingRoomSlots, setBookingRoomSlots] = useState<
    Array<{ roomTypeId: string; roomId: string; customTotalAmount: string }>
  >([{ roomTypeId: '', roomId: '', customTotalAmount: '' }]);
  const [newBooking, setNewBooking] = useState({
    guestName: '',
    guestEmail: '',
    guestPhone: '',
    guestHomeAddress: '',
    passportOrId: '',
    nationality: 'United States',
    checkInDate: new Date().toISOString().split('T')[0],
    checkOutDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    checkInTime: '14:00',
    checkOutTime: '11:00',
    adultsCount: 2,
    childrenCount: 0,
    depositPaid: 0,
    depositPaymentMethod: 'CASH',
    source: 'DIRECT',
    specialRequests: '',
  });

  const handleBookingTotalGuestsChange = (rawVal: number) => {
    const nextTotal = Math.max(1, Math.floor(Number(rawVal) || 1));
    setNewBooking((prev) => ({
      ...prev,
      adultsCount: nextTotal,
      childrenCount: 0,
    }));
    const maxAdditional = Math.max(0, nextTotal - 1);
    setAdditionalGuestIds((prev) =>
      prev.length > maxAdditional ? prev.slice(0, maxAdditional) : prev,
    );
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [resData, typesData, roomsData] = await Promise.all([
        pmsApi.getReservations(),
        pmsApi.getRoomTypes(),
        pmsApi.getRooms(),
      ]);
      setReservations(resData);
      setRoomTypes(typesData);
      setAvailableRooms(roomsData);
      if (typesData.length > 0) {
        setBookingRoomSlots((prev) =>
          prev.map((slot) => (slot.roomTypeId ? slot : { ...slot, roomTypeId: typesData[0].id })),
        );
      }
    } catch (err: any) {
      alert('Failed to load reservations: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const isBookingSameDay =
    Boolean(newBooking.checkInDate) &&
    Boolean(newBooking.checkOutDate) &&
    newBooking.checkInDate === newBooking.checkOutDate;

  const bookingShortStayHours = (() => {
    if (!isBookingSameDay || !newBooking.checkInTime || !newBooking.checkOutTime) return 0;
    const s = new Date(`${newBooking.checkInDate}T${newBooking.checkInTime}:00`).getTime();
    const e = new Date(`${newBooking.checkOutDate}T${newBooking.checkOutTime}:00`).getTime();
    if (isNaN(s) || isNaN(e) || e <= s) return 0;
    return Number(((e - s) / (1000 * 60 * 60)).toFixed(2));
  })();

  const bookingNights =
    !isBookingSameDay && newBooking.checkInDate && newBooking.checkOutDate
      ? Math.max(
          1,
          Math.ceil(
            (new Date(newBooking.checkOutDate).getTime() -
              new Date(newBooking.checkInDate).getTime()) /
              86400000,
          ),
        )
      : 0;

  const computeSlotAutoAmount = (roomTypeId: string) => {
    const rt = roomTypes.find((t) => t.id === roomTypeId);
    if (!rt) return 0;
    const nightly = Number(rt.basePricePerNight || 0);
    const hourly =
      rt.hourlyRate != null && Number(rt.hourlyRate) > 0 ? Number(rt.hourlyRate) : null;
    if (isBookingSameDay) {
      if (hourly !== null && bookingShortStayHours > 0) {
        return Number((bookingShortStayHours * hourly).toFixed(2));
      }
      return nightly;
    }
    return Number((Math.max(1, bookingNights) * nightly).toFixed(2));
  };

  const resolvedBookingSlots = bookingRoomSlots.map((slot) => {
    const autoAmt = computeSlotAutoAmount(slot.roomTypeId);
    const effectiveAmt =
      slot.customTotalAmount.trim() !== '' && !isNaN(Number(slot.customTotalAmount))
        ? Number(slot.customTotalAmount)
        : autoAmt;
    return { ...slot, autoAmt, effectiveAmt };
  });

  const combinedBookingTotal = Number(
    resolvedBookingSlots.reduce((sum, s) => sum + s.effectiveAmt, 0).toFixed(2),
  );

  const handleAddBookingRoomSlot = () => {
    setBookingRoomSlots((prev) => [
      ...prev,
      { roomTypeId: roomTypes[0]?.id || '', roomId: '', customTotalAmount: '' },
    ]);
  };

  const handleRemoveBookingRoomSlot = (index: number) => {
    if (bookingRoomSlots.length <= 1) return;
    setBookingRoomSlots((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateBookingRoomSlot = (
    index: number,
    field: 'roomTypeId' | 'roomId' | 'customTotalAmount',
    value: string,
  ) => {
    setBookingRoomSlots((prev) =>
      prev.map((slot, i) => {
        if (i !== index) return slot;
        if (field === 'roomTypeId') {
          return { ...slot, roomTypeId: value, roomId: '' };
        }
        return { ...slot, [field]: value };
      }),
    );
  };

  const applyBookingShortStayPreset = (hours: number) => {
    const baseTime = newBooking.checkInTime || '08:00';
    const [hh, mm] = baseTime.split(':').map(Number);
    const startMins = (isNaN(hh) ? 8 : hh) * 60 + (isNaN(mm) ? 0 : mm);
    const endMins = Math.min(23 * 60 + 59, startMins + hours * 60);
    const endH = String(Math.floor(endMins / 60)).padStart(2, '0');
    const endM = String(endMins % 60).padStart(2, '0');
    setNewBooking((prev) => ({
      ...prev,
      checkOutDate: prev.checkInDate,
      checkInTime: baseTime,
      checkOutTime: `${endH}:${endM}`,
    }));
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newBooking.checkOutDate < newBooking.checkInDate) {
      alert('Check-out date cannot be before check-in date.');
      return;
    }
    if (isBookingSameDay && (!newBooking.checkInTime || !newBooking.checkOutTime || bookingShortStayHours <= 0)) {
      alert('For same-day short stays, check-out time must be after check-in time.');
      return;
    }
    if (bookingRoomSlots.some((s) => !s.roomTypeId)) {
      alert('Please select a room type for every room.');
      return;
    }
    const pickedRoomIds = bookingRoomSlots.map((s) => s.roomId).filter(Boolean);
    if (new Set(pickedRoomIds).size !== pickedRoomIds.length) {
      alert('The same physical room cannot be pre-assigned twice.');
      return;
    }
    if (isSimplifiedGuestMode && !newBooking.passportOrId.trim()) {
      alert('Primary guest NIC or Passport number is required.');
      return;
    }
    setCreatingBooking(true);
    try {
      const totalGuests = Math.max(1, Math.floor(Number(newBooking.adultsCount) || 1));
      const cleanedExtras = additionalGuestIds
        .map((item) => ({
          idNumber: item.idNumber.trim(),
          guestName: item.guestName?.trim() || undefined,
        }))
        .filter((item) => item.idNumber.length > 0);

      const roomsPayload = bookingRoomSlots.map((s) => ({
        roomTypeId: s.roomTypeId,
        roomId: s.roomId || undefined,
        customTotalAmount:
          s.customTotalAmount.trim() !== '' ? Number(s.customTotalAmount) : undefined,
      }));

      await pmsApi.createReservation({
        guestName: newBooking.guestName,
        guestEmail: newBooking.guestEmail,
        guestPhone: newBooking.guestPhone,
        guestHomeAddress: newBooking.guestHomeAddress.trim() || undefined,
        passportOrId: newBooking.passportOrId,
        nationality: isSimplifiedGuestMode ? undefined : newBooking.nationality,
        roomTypeId: roomsPayload[0].roomTypeId,
        roomId: roomsPayload[0].roomId,
        rooms: roomsPayload,
        checkInDate: newBooking.checkInDate,
        checkOutDate: newBooking.checkOutDate,
        checkInTime: newBooking.checkInTime || undefined,
        checkOutTime: newBooking.checkOutTime || undefined,
        adultsCount: totalGuests,
        childrenCount: isSimplifiedGuestMode ? 0 : Number(newBooking.childrenCount),
        totalGuests: isSimplifiedGuestMode ? totalGuests : undefined,
        additionalGuestIds: isSimplifiedGuestMode ? cleanedExtras : undefined,
        depositPaid: Number(newBooking.depositPaid) || 0,
        depositPaymentMethod:
          Number(newBooking.depositPaid) > 0 ? newBooking.depositPaymentMethod : undefined,
        source: newBooking.source,
        specialRequests: newBooking.specialRequests,
        hasCommission: isCommissionEnabled ? hasCommission : undefined,
        commissionAmount:
          isCommissionEnabled && hasCommission
            ? Number(commissionAmount || 500)
            : undefined,
        commissionPaidNow: isCommissionEnabled && hasCommission ? commissionPaidNow : undefined,
        commissionNotes:
          isCommissionEnabled && hasCommission && commissionNotes.trim()
            ? commissionNotes.trim()
            : undefined,
      });

      setAdditionalGuestIds([]);
      setHasCommission(false);
      setCommissionAmount('500');
      setCommissionPaidNow(false);
      setCommissionNotes('');
      setBookingRoomSlots([
        { roomTypeId: roomTypes[0]?.id || '', roomId: '', customTotalAmount: '' },
      ]);
      setNewBooking((prev) => ({
        ...prev,
        guestName: '',
        guestEmail: '',
        guestPhone: '',
        guestHomeAddress: '',
        passportOrId: '',
        depositPaid: 0,
        depositPaymentMethod: 'CASH',
        specialRequests: '',
      }));
      setNewBookingModalOpen(false);
      await loadData();
    } catch (err: any) {
      alert('Failed to create reservation: ' + err.message);
    } finally {
      setCreatingBooking(false);
    }
  };

  const filteredReservations = reservations.filter((r) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      r.reservationNumber?.toLowerCase().includes(q) ||
      r.guest?.fullName?.toLowerCase().includes(q) ||
      r.room?.roomNumber?.toLowerCase().includes(q) ||
      r.roomType?.name?.toLowerCase().includes(q);

    if (!matchesSearch) return false;

    if (statusFilter === 'CONFIRMED') return r.status === 'CONFIRMED';
    if (statusFilter === 'CHECKED_IN') return r.status === 'CHECKED_IN';
    if (statusFilter === 'CHECKED_OUT') return r.status === 'CHECKED_OUT';

    return true;
  });

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0] mb-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00C48C] animate-pulse"></span>
              Real MySQL Reservations & Booking Engine
            </div>
            <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
              Reservations & Guest Stays
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Manage arrivals, assign room keys, handle deposits, and track stay folios.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/pms/front-desk"
              className="flex items-center gap-1.5 px-3 py-2 bg-white border border-[#CBD5E1] text-[#334155] text-xs font-bold rounded-xl hover:bg-[#F8FAFC] transition shadow-2xs"
            >
              <Key className="w-3.5 h-3.5 text-[#00C48C]" />
              <span>Front Desk Folios</span>
            </Link>
            <button
              onClick={() => setNewBookingModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold rounded-xl transition shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Reservation</span>
            </button>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="bg-white p-3.5 rounded-2xl border border-[#E2E8F0] shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Guest Name, Booking #, Room Number..."
              className="w-full pl-9 pr-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:border-[#00C48C]"
            />
          </div>

          <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                statusFilter === 'ALL'
                  ? 'bg-[#0F172A] text-white shadow-2xs'
                  : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              All Bookings ({reservations.length})
            </button>
            <button
              onClick={() => setStatusFilter('CHECKED_IN')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                statusFilter === 'CHECKED_IN'
                  ? 'bg-[#00C48C] text-white shadow-2xs'
                  : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Checked-In ({reservations.filter((r) => r.status === 'CHECKED_IN').length})
            </button>
            <button
              onClick={() => setStatusFilter('CONFIRMED')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                statusFilter === 'CONFIRMED'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Confirmed ({reservations.filter((r) => r.status === 'CONFIRMED').length})
            </button>
            <button
              onClick={() => setStatusFilter('CHECKED_OUT')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                statusFilter === 'CHECKED_OUT'
                  ? 'bg-slate-600 text-white shadow-2xs'
                  : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Checked-Out ({reservations.filter((r) => r.status === 'CHECKED_OUT').length})
            </button>
          </div>
        </div>

        {/* Reservations Table matching Template */}
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#64748B] uppercase font-bold text-[10px] tracking-wider border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-5 py-3.5">Booking ID</th>
                  <th className="px-5 py-3.5">Guest Profile</th>
                  <th className="px-5 py-3.5">Room & Tier</th>
                  <th className="px-5 py-3.5">Stay Duration</th>
                  <th className="px-5 py-3.5">Total Lodging</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] font-medium text-[#334155]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-[#94A3B8]">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#00C48C]" />
                      Loading bookings from database...
                    </td>
                  </tr>
                ) : reservations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center">
                      <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] text-[#00C48C] flex items-center justify-center mx-auto mb-3 border border-[#A7F3D0]">
                        <CalendarCheck className="w-6 h-6" />
                      </div>
                      <p className="font-bold text-sm text-[#0F172A]">No reservations or stays recorded yet</p>
                      <p className="text-xs text-[#64748B] mt-1 mb-4">
                        All bookings are completely dynamic. Create your first guest reservation to start tracking stays and folios.
                      </p>
                      <button
                        onClick={() => setNewBookingModalOpen(true)}
                        className="inline-flex items-center gap-2 px-4 py-2 bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold rounded-xl transition shadow-xs"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Create First Booking</span>
                      </button>
                    </td>
                  </tr>
                ) : filteredReservations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-[#94A3B8]">
                      No reservations found matching criteria.
                    </td>
                  </tr>
                ) : (
                  filteredReservations.map((res) => {
                    const isCheckedIn = res.status === 'CHECKED_IN';
                    const isConfirmed = res.status === 'CONFIRMED';
                    const isCheckedOut = res.status === 'CHECKED_OUT';

                    return (
                      <tr key={res.id} className="hover:bg-[#F8FAFC] transition">
                        {/* Booking ID */}
                        <td className="px-5 py-3.5 font-mono text-[11px] font-bold text-[#0F172A]">
                          #{res.reservationNumber}
                        </td>

                        {/* Guest Profile */}
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-[#00C48C]/10 text-[#00C48C] font-bold flex items-center justify-center text-xs">
                              {res.guest?.fullName?.charAt(0) || 'G'}
                            </div>
                            <div>
                              <div className="font-bold text-[#0F172A] leading-tight">
                                {res.guest?.fullName}
                              </div>
                              <div className="text-[10.5px] text-[#64748B]">
                                {res.guest?.homeAddress || res.guest?.nationality || 'Guest'}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Room & Tier */}
                        <td className="px-5 py-3.5">
                          {(() => {
                            const roomNums = getReservationRoomNumbers(res);
                            const roomsCount = getReservationRoomsCount(res);
                            return (
                              <>
                                <div className="font-bold text-[#0F172A] flex items-center gap-1.5 flex-wrap">
                                  <span>
                                    {roomNums.length > 0
                                      ? roomNums.map((n) => `#${n}`).join(', ')
                                      : 'Unassigned'}
                                  </span>
                                  {roomsCount > 1 && (
                                    <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-700 text-[9.5px] font-bold">
                                      {roomsCount} ROOMS
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10.5px] text-[#64748B]">
                                  {roomsCount > 1 && Array.isArray(res.reservationRooms)
                                    ? Array.from(
                                        new Set(
                                          res.reservationRooms
                                            .map((rr: any) => rr.roomType?.name)
                                            .filter(Boolean),
                                        ),
                                      ).join(' + ') || res.roomType?.name || 'Group Booking'
                                    : res.roomType?.name || 'Standard Tier'}
                                </div>
                              </>
                            );
                          })()}
                        </td>

                        {/* Stay Duration */}
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                            <span>{formatStayDuration(res)}</span>
                            {res.stayType === 'SHORT_STAY' && (
                              <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 text-[9.5px] font-bold">
                                DAY-USE
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-[#64748B] font-mono">
                            {formatStayWindow(res)}
                          </div>
                        </td>

                        {/* Total Price */}
                        <td className="px-5 py-3.5">
                          <div className="font-mono font-bold text-sm text-[#0F172A]">
                            Rs. {Number(res.totalAmount).toLocaleString('en-LK', { minimumFractionDigits: 2 })}
                          </div>
                          {Number(res.depositPaid) > 0 && (
                            <div className="text-[10px] text-[#00C48C] font-semibold">
                              Deposit: Rs. {Number(res.depositPaid).toLocaleString('en-LK', { minimumFractionDigits: 2 })}
                              {res.depositPaymentMethod && (
                                <span className="ml-1 text-[9.5px] font-bold text-[#64748B]">
                                  ({res.depositPaymentMethod === 'BANK_TRANSFER' ? 'Bank' : res.depositPaymentMethod})
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Status */}
                        <td className="px-5 py-3.5">
                          <span
                            className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md ${
                              isCheckedIn
                                ? 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                                : isConfirmed
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : isCheckedOut
                                ? 'bg-slate-100 text-slate-700 border border-slate-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {isCheckedIn
                              ? 'Checked-in'
                              : isConfirmed
                              ? 'Confirmed'
                              : isCheckedOut
                              ? 'Checked-out'
                              : res.status}
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            href={`/dashboard/pms/front-desk?resId=${res.id}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC] font-bold text-[11px] transition shadow-2xs"
                          >
                            <Key className="w-3.5 h-3.5 text-[#00C48C]" />
                            <span>{isCheckedIn ? 'View Folio' : 'Front Desk'}</span>
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: New Reservation */}
        {newBookingModalOpen && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setNewBookingModalOpen(false);
            }}
            className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-50"
          >
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-[#F1F5F9] mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#00C48C]/10 text-[#00C48C] flex items-center justify-center">
                    <Luggage className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">New Guest Reservation</h3>
                    <p className="text-[11px] text-[#64748B]">Create a lodging booking with real rate calculation.</p>
                  </div>
                </div>
                <button
                  onClick={() => setNewBookingModalOpen(false)}
                  className="text-[#94A3B8] hover:text-[#0F172A]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateReservation} className="space-y-4">
                {/* Guest Information */}
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">Guest Full Name</label>
                  <input
                    type="text"
                    required
                    value={newBooking.guestName}
                    onChange={(e) => setNewBooking({ ...newBooking, guestName: e.target.value })}
                    placeholder="e.g. Angela Vance"
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:border-[#00C48C]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">Email</label>
                    <input
                      type="email"
                      value={newBooking.guestEmail}
                      onChange={(e) => setNewBooking({ ...newBooking, guestEmail: e.target.value })}
                      placeholder="angela@example.com"
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">Phone</label>
                    <input
                      type="text"
                      value={newBooking.guestPhone}
                      onChange={(e) => setNewBooking({ ...newBooking, guestPhone: e.target.value })}
                      placeholder="+1 555-0142"
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">Home Address</label>
                  <input
                    type="text"
                    value={newBooking.guestHomeAddress}
                    onChange={(e) => setNewBooking({ ...newBooking, guestHomeAddress: e.target.value })}
                    placeholder="e.g. No. 45, Main Street, Balangoda"
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                  />
                </div>

                {isSimplifiedGuestMode ? (
                  <AdditionalGuestIdsSection
                    primaryId={newBooking.passportOrId}
                    onPrimaryIdChange={(val) =>
                      setNewBooking({ ...newBooking, passportOrId: val })
                    }
                    totalGuests={newBooking.adultsCount}
                    additionalIds={additionalGuestIds}
                    onAdditionalIdsChange={setAdditionalGuestIds}
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#334155] mb-1">Passport / ID #</label>
                      <input
                        type="text"
                        value={newBooking.passportOrId}
                        onChange={(e) => setNewBooking({ ...newBooking, passportOrId: e.target.value })}
                        placeholder="US-9823412"
                        className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#334155] mb-1">Nationality</label>
                      <input
                        type="text"
                        value={newBooking.nationality}
                        onChange={(e) => setNewBooking({ ...newBooking, nationality: e.target.value })}
                        placeholder="United States"
                        className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* Stay Dates & Times */}
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-bold text-[#334155]">
                      <Clock className="w-3.5 h-3.5 text-[#00C48C]" />
                      <span>Stay Schedule</span>
                      {isBookingSameDay && (
                        <span className="px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-700 text-[10px] font-bold">
                          SHORT STAY{bookingShortStayHours > 0 ? ` · ${bookingShortStayHours} hrs` : ''}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-semibold text-[#64748B] mr-0.5">Quick Day-Use:</span>
                      {[2, 3, 4, 6].map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => applyBookingShortStayPreset(h)}
                          className="px-2 py-0.5 rounded-md bg-white hover:bg-blue-50 border border-[#CBD5E1] hover:border-blue-300 text-[10px] font-bold text-[#334155] hover:text-blue-700 transition"
                        >
                          {h}h
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[#334155] mb-1">Check-In Date</label>
                      <input
                        type="date"
                        required
                        value={newBooking.checkInDate}
                        onChange={(e) => setNewBooking({ ...newBooking, checkInDate: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#334155] mb-1">Check-In Time</label>
                      <input
                        type="time"
                        value={newBooking.checkInTime}
                        onChange={(e) => setNewBooking({ ...newBooking, checkInTime: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#334155] mb-1">Check-Out Date</label>
                      <input
                        type="date"
                        required
                        value={newBooking.checkOutDate}
                        onChange={(e) => setNewBooking({ ...newBooking, checkOutDate: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#334155] mb-1">Check-Out Time</label>
                      <input
                        type="time"
                        value={newBooking.checkOutTime}
                        onChange={(e) => setNewBooking({ ...newBooking, checkOutTime: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono font-semibold"
                      />
                    </div>
                  </div>
                </div>

                {/* Room Type & Pre-assignment (Multi-Room Family / Group Support) */}
                {roomTypes.length === 0 ? (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs">
                    <p className="font-bold mb-1">No Room Types Available</p>
                    <p className="text-[11px] mb-3">Please configure at least one Room Type in Rooms & Housekeeping before creating bookings.</p>
                    <Link
                      href="/dashboard/pms/rooms"
                      className="inline-block px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs"
                    >
                      Go to Rooms & Housekeeping &rarr;
                    </Link>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-[#334155]">
                        <BedDouble className="w-3.5 h-3.5 text-[#00C48C]" />
                        <span>
                          {bookingRoomSlots.length > 1
                            ? `Rooms in Booking (${bookingRoomSlots.length})`
                            : 'Room Selection'}
                        </span>
                        {bookingRoomSlots.length > 1 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-700 text-[10px] font-bold">
                            FAMILY / GROUP
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={handleAddBookingRoomSlot}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] text-[#065F46] text-[10.5px] font-bold transition"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Another Room</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {resolvedBookingSlots.map((slot, idx) => {
                        const pickedElsewhere = new Set(
                          bookingRoomSlots
                            .filter((_, otherIdx) => otherIdx !== idx)
                            .map((s) => s.roomId)
                            .filter(Boolean),
                        );
                        const matchingAvailRooms = availableRooms.filter(
                          (r) =>
                            r.status === 'AVAILABLE' &&
                            !pickedElsewhere.has(r.id) &&
                            (!slot.roomTypeId || r.roomTypeId === slot.roomTypeId),
                        );
                        return (
                          <div
                            key={idx}
                            className="p-2.5 rounded-xl bg-white border border-[#E2E8F0] space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10.5px] font-bold text-[#64748B]">
                                Room {idx + 1}
                              </span>
                              {bookingRoomSlots.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveBookingRoomSlot(idx)}
                                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-rose-500 hover:text-rose-700"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Remove</span>
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10.5px] font-bold text-[#334155] mb-1">
                                  Room Type
                                </label>
                                <select
                                  value={slot.roomTypeId}
                                  onChange={(e) =>
                                    handleUpdateBookingRoomSlot(idx, 'roomTypeId', e.target.value)
                                  }
                                  className="w-full px-2.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-bold"
                                >
                                  {roomTypes.map((rt) => (
                                    <option key={rt.id} value={rt.id}>
                                      {rt.name} (Rs. {Number(rt.basePricePerNight).toLocaleString('en-LK')}/nt
                                      {rt.hourlyRate != null && Number(rt.hourlyRate) > 0
                                        ? ` · Rs. ${Number(rt.hourlyRate).toLocaleString('en-LK')}/hr`
                                        : ''}
                                      )
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10.5px] font-bold text-[#334155] mb-1">
                                  Assign Room (Optional)
                                </label>
                                <select
                                  value={slot.roomId}
                                  onChange={(e) =>
                                    handleUpdateBookingRoomSlot(idx, 'roomId', e.target.value)
                                  }
                                  className="w-full px-2.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-semibold"
                                >
                                  <option value="">Assign at Check-in</option>
                                  {matchingAvailRooms.map((r) => (
                                    <option key={r.id} value={r.id}>
                                      #{r.roomNumber} ({r.roomType?.name})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-[#64748B] font-medium">
                                Custom room rate (optional):
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={slot.customTotalAmount}
                                onChange={(e) =>
                                  handleUpdateBookingRoomSlot(
                                    idx,
                                    'customTotalAmount',
                                    e.target.value,
                                  )
                                }
                                placeholder={`Auto: ${slot.autoAmt.toFixed(2)}`}
                                className="w-36 px-2.5 py-1 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-mono font-bold text-[#0F172A] text-right focus:bg-white focus:outline-none focus:border-[#00C48C]"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Guests / Deposit */}
                {isSimplifiedGuestMode ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#334155] mb-1">
                        Number of Guests (People) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={newBooking.adultsCount}
                        onChange={(e) =>
                          handleBookingTotalGuestsChange(Number(e.target.value))
                        }
                        className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#334155] mb-1">Advance Deposit</label>
                      <div className="flex items-center bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl overflow-hidden focus-within:border-[#00C48C] focus-within:bg-white transition">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={newBooking.depositPaid}
                          onChange={(e) =>
                            setNewBooking({ ...newBooking, depositPaid: Number(e.target.value) })
                          }
                          className="w-full min-w-0 px-3 py-2 bg-transparent text-xs font-mono font-bold text-[#00C48C] focus:outline-none"
                        />
                        <div className="h-5 w-px bg-[#CBD5E1] shrink-0" />
                        <select
                          aria-label="Deposit payment method"
                          value={newBooking.depositPaymentMethod}
                          onChange={(e) =>
                            setNewBooking({
                              ...newBooking,
                              depositPaymentMethod: e.target.value,
                            })
                          }
                          className="px-2.5 py-2 bg-transparent text-[11px] font-bold text-[#334155] focus:outline-none cursor-pointer shrink-0"
                        >
                          <option value="CASH">Cash</option>
                          <option value="CARD">Card</option>
                          <option value="BANK_TRANSFER">Bank</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-[1fr_1fr_1.6fr] gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#334155] mb-1">Adults</label>
                      <input
                        type="number"
                        min="1"
                        value={newBooking.adultsCount}
                        onChange={(e) => setNewBooking({ ...newBooking, adultsCount: Number(e.target.value) })}
                        className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#334155] mb-1">Children</label>
                      <input
                        type="number"
                        min="0"
                        value={newBooking.childrenCount}
                        onChange={(e) => setNewBooking({ ...newBooking, childrenCount: Number(e.target.value) })}
                        className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#334155] mb-1">Advance Deposit</label>
                      <div className="flex items-center bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl overflow-hidden focus-within:border-[#00C48C] focus-within:bg-white transition">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={newBooking.depositPaid}
                          onChange={(e) =>
                            setNewBooking({ ...newBooking, depositPaid: Number(e.target.value) })
                          }
                          className="w-full min-w-0 px-3 py-2 bg-transparent text-xs font-mono font-bold text-[#00C48C] focus:outline-none"
                        />
                        <div className="h-5 w-px bg-[#CBD5E1] shrink-0" />
                        <select
                          aria-label="Deposit payment method"
                          value={newBooking.depositPaymentMethod}
                          onChange={(e) =>
                            setNewBooking({
                              ...newBooking,
                              depositPaymentMethod: e.target.value,
                            })
                          }
                          className="px-2 py-2 bg-transparent text-[11px] font-bold text-[#334155] focus:outline-none cursor-pointer shrink-0"
                        >
                          <option value="CASH">Cash</option>
                          <option value="CARD">Card</option>
                          <option value="BANK_TRANSFER">Bank</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Combined Estimated Lodging */}
                {roomTypes.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#065F46]">
                      {bookingRoomSlots.length > 1
                        ? `Combined Lodging (${bookingRoomSlots.length} Rooms · `
                        : 'Estimated Lodging ('}
                      {isBookingSameDay
                        ? `Short Stay ${bookingShortStayHours} hrs · ${formatTime12h(newBooking.checkInTime)} → ${formatTime12h(newBooking.checkOutTime)})`
                        : `${bookingNights} ${bookingNights === 1 ? 'Night' : 'Nights'})`}
                    </span>
                    <span className="font-mono font-extrabold text-[#065F46]">
                      Rs.{' '}
                      {combinedBookingTotal.toLocaleString('en-LK', {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                )}

                {isCommissionEnabled && (
                  <BookingCommissionSection
                    enabled={hasCommission}
                    onEnabledChange={setHasCommission}
                    amount={commissionAmount}
                    onAmountChange={setCommissionAmount}
                    paidNow={commissionPaidNow}
                    onPaidNowChange={setCommissionPaidNow}
                    notes={commissionNotes}
                    onNotesChange={setCommissionNotes}
                    currency="LKR"
                  />
                )}

                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">Special Requests</label>
                  <textarea
                    rows={2}
                    value={newBooking.specialRequests}
                    onChange={(e) => setNewBooking({ ...newBooking, specialRequests: e.target.value })}
                    placeholder="e.g. Honeymoon setup, high floor, quiet corner"
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                  />
                </div>

                <div className="pt-3 flex justify-end gap-2 border-t border-[#F1F5F9]">
                  <button
                    type="button"
                    onClick={() => setNewBookingModalOpen(false)}
                    className="px-4 py-2 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingBooking || roomTypes.length === 0}
                    className="px-4 py-2 bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50"
                  >
                    {creatingBooking ? 'Saving...' : 'Confirm Booking'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
