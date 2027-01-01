'use client';

import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import DashboardLayout from '@/components/DashboardLayout';
import { pmsApi, authStorage } from '@/lib/api';
import { getUserPermissions } from '@/lib/permissions';
import { useTenantModule } from '@/lib/useTenantModule';
import { getSocket } from '@/lib/socket';
import {
  Key,
  DoorOpen,
  LogOut,
  Receipt,
  CheckCircle2,
  UserPlus,
  X,
  Search,
  Sparkles,
  RefreshCw,
  FileSpreadsheet,
  ArrowLeftRight,
  CalendarClock,
  Ban,
  Users,
  Wallet,
  BedDouble,
  History,
  AlertTriangle,
  Coins,
} from 'lucide-react';
import DailyInfoSheetTab from './components/DailyInfoSheetTab';
import CommissionsTab from './components/CommissionsTab';
import GuestFolioModal from './components/GuestFolioModal';
import WalkInCheckInModal from './components/WalkInCheckInModal';
import AdditionalGuestIdsSection, {
  AdditionalGuestIdEntry,
} from './components/AdditionalGuestIdsSection';
import {
  FrontDeskOverview,
  FrontDeskReservation,
  GuestFolioDetail,
  formatMoney,
  formatStayDuration,
  formatStayWindow,
  formatTime12h,
  getReservationRoomNumbers,
  getReservationRoomsCount,
  getErrorMessage,
} from './components/frontDeskUtils';

type FrontDeskTab =
  | 'IN_HOUSE'
  | 'ARRIVALS'
  | 'DEPARTURES'
  | 'HISTORY'
  | 'DAILY_SHEET'
  | 'COMMISSIONS';
type SourceFilter = 'ALL' | 'DIRECT' | 'WALK_IN' | 'OTA';
type BalanceFilter = 'ALL' | 'BALANCE_DUE' | 'SETTLED';

function FrontDeskContent() {
  const searchParams = useSearchParams();
  const preselectedResId = searchParams.get('resId');
  const initialTabParam = searchParams.get('tab')?.toUpperCase();

  const [overview, setOverview] = useState<FrontDeskOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<FrontDeskTab>(() => {
    if (
      initialTabParam === 'ARRIVALS' ||
      initialTabParam === 'DEPARTURES' ||
      initialTabParam === 'HISTORY' ||
      initialTabParam === 'DAILY_SHEET' ||
      initialTabParam === 'COMMISSIONS'
    ) {
      return initialTabParam;
    }
    return 'IN_HOUSE';
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [canAdjustFolio] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const user = authStorage.getTenantUser() || authStorage.getUser('tenant');
    if (!user) return false;
    const perms = getUserPermissions(user);
    return (
      user.role === 'TENANT_ADMIN' ||
      user.role === 'SUPER_ADMIN' ||
      perms.includes('pms_folio_adjustments')
    );
  });

  const isSimplifiedGuestMode = useTenantModule('pms_simplified_guest_ids');
  const isCommissionEnabled = useTenantModule('pms_referral_commissions');

  // Walk-In Modal
  const [walkInOpen, setWalkInOpen] = useState(false);

  // Check-In Modal State
  const [checkInModalOpen, setCheckInModalOpen] = useState(false);
  const [selectedResForCheckIn, setSelectedResForCheckIn] =
    useState<FrontDeskReservation | null>(null);
  const [checkInAdditionalIds, setCheckInAdditionalIds] = useState<
    AdditionalGuestIdEntry[]
  >([]);
  const [checkInRoomAssignments, setCheckInRoomAssignments] = useState<
    Record<string, string>
  >({});
  const [checkInForm, setCheckInForm] = useState({
    roomId: '',
    passportOrId: '',
    nationality: '',
    phone: '',
    email: '',
    homeAddress: '',
    specialRequests: '',
  });
  const [checkingIn, setCheckingIn] = useState(false);

  // Folio Modal State
  const [folioModalOpen, setFolioModalOpen] = useState(false);
  const [activeFolio, setActiveFolio] = useState<GuestFolioDetail | null>(null);
  const [loadingFolio, setLoadingFolio] = useState(false);
  const activeFolioResIdRef = useRef<string | null>(null);
  const activeFolioIdRef = useRef<string | null>(null);
  const preselectedHandledRef = useRef(false);

  // Room Move Modal State
  const [moveRoomModalRes, setMoveRoomModalRes] = useState<FrontDeskReservation | null>(null);
  const [moveRoomSlotId, setMoveRoomSlotId] = useState<string | undefined>(undefined);
  const [moveRoomForm, setMoveRoomForm] = useState({
    targetRoomId: '',
    reason: '',
    adjustRate: true,
  });
  const [movingRoom, setMovingRoom] = useState(false);

  // Adjust Stay Dates Modal State
  const [adjustDatesModalRes, setAdjustDatesModalRes] =
    useState<FrontDeskReservation | null>(null);
  const [adjustDatesForm, setAdjustDatesForm] = useState({
    checkOutDate: '',
    checkOutTime: '',
    customTotalAmount: '',
    reason: '',
  });
  const [adjustingDates, setAdjustingDates] = useState(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  const openFolioModal = useCallback(
    async (reservationId: string) => {
      activeFolioResIdRef.current = reservationId;
      setLoadingFolio(true);
      setFolioModalOpen(true);
      try {
        const folio: GuestFolioDetail = await pmsApi.getFolio(reservationId);
        setActiveFolio(folio);
        activeFolioIdRef.current = folio?.id || null;
      } catch (err: unknown) {
        showToast('error', 'Failed to load guest folio: ' + getErrorMessage(err));
        setFolioModalOpen(false);
        activeFolioResIdRef.current = null;
        activeFolioIdRef.current = null;
      } finally {
        setLoadingFolio(false);
      }
    },
    [showToast],
  );

  const refreshActiveFolio = useCallback(async (reservationId: string) => {
    try {
      const folio: GuestFolioDetail = await pmsApi.getFolio(reservationId);
      setActiveFolio(folio);
      activeFolioIdRef.current = folio?.id || null;
    } catch (err) {
      console.error('Failed to refresh active folio:', err);
    }
  }, []);

  const openCheckInModal = useCallback((reservation: FrontDeskReservation) => {
    setSelectedResForCheckIn(reservation);
    const pendingSlots = (reservation.reservationRooms || []).filter(
      (rr) => rr.status === 'CONFIRMED',
    );
    const initialAssignments: Record<string, string> = {};
    for (const slot of pendingSlots) {
      initialAssignments[slot.id] = slot.roomId || '';
    }
    setCheckInRoomAssignments(initialAssignments);
    setCheckInForm({
      roomId: reservation.roomId || pendingSlots[0]?.roomId || '',
      passportOrId: reservation.guest?.passportOrId || '',
      nationality: reservation.guest?.nationality || '',
      phone: reservation.guest?.phone || '',
      email: reservation.guest?.email || '',
      homeAddress: reservation.guest?.homeAddress || '',
      specialRequests: reservation.specialRequests || '',
    });
    setCheckInAdditionalIds(
      Array.isArray(reservation.additionalGuestIds)
        ? reservation.additionalGuestIds.map((entry) => ({
            idNumber: entry.idNumber || '',
            guestName: entry.guestName || '',
          }))
        : [],
    );
    setCheckInModalOpen(true);
  }, []);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data: FrontDeskOverview = await pmsApi.getFrontDeskOverview();
      setOverview(data);
    } catch (err: unknown) {
      showToast('error', 'Error loading front desk: ' + getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data: FrontDeskOverview = await pmsApi.getFrontDeskOverview();
        if (cancelled) return;
        setOverview(data);

        if (preselectedResId && !preselectedHandledRef.current) {
          preselectedHandledRef.current = true;
          const found = (data?.reservations || []).find((r) => r.id === preselectedResId);
          if (found) {
            if (found.status === 'CHECKED_IN' || found.status === 'CHECKED_OUT') {
              void openFolioModal(found.id);
            } else if (found.status === 'CONFIRMED') {
              setActiveTab('ARRIVALS');
              openCheckInModal(found);
            }
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          showToast('error', 'Error loading front desk: ' + getErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    const socket = getSocket();
    if (!socket) {
      return () => {
        cancelled = true;
      };
    }

    const onRoomUpdated = () => {
      pmsApi.getFrontDeskOverview().then(setOverview).catch(console.error);
    };

    const onFolioUpdated = (payload: { id?: string; reservationId?: string } | undefined) => {
      pmsApi.getFrontDeskOverview().then(setOverview).catch(console.error);
      const currentResId = activeFolioResIdRef.current;
      const currentFolioId = activeFolioIdRef.current;
      if (
        currentResId &&
        (!payload?.id ||
          payload.id === currentFolioId ||
          payload.reservationId === currentResId)
      ) {
        void refreshActiveFolio(currentResId);
      }
    };

    socket.on('events:room:updated', onRoomUpdated);
    socket.on('events:folio:updated', onFolioUpdated);

    return () => {
      cancelled = true;
      socket.off('events:room:updated', onRoomUpdated);
      socket.off('events:folio:updated', onFolioUpdated);
    };
  }, [preselectedResId, openFolioModal, openCheckInModal, refreshActiveFolio, showToast]);

  const handleCloseFolioModal = () => {
    setFolioModalOpen(false);
    setActiveFolio(null);
    activeFolioResIdRef.current = null;
    activeFolioIdRef.current = null;
  };

  const handleExecuteCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResForCheckIn) return;

    const pendingSlots = (selectedResForCheckIn.reservationRooms || []).filter(
      (rr) => rr.status === 'CONFIRMED',
    );
    const isMultiSlotCheckIn = pendingSlots.length > 1 || (selectedResForCheckIn.reservationRooms || []).length > 1;

    let roomAssignments: Array<{ reservationRoomId: string; roomId: string }> | undefined;
    if (isMultiSlotCheckIn && pendingSlots.length > 0) {
      roomAssignments = pendingSlots
        .map((slot) => ({
          reservationRoomId: slot.id,
          roomId: checkInRoomAssignments[slot.id] || '',
        }))
        .filter((a) => Boolean(a.roomId));

      if (roomAssignments.length === 0) {
        showToast('error', 'Please assign a clean available room to at least one room in this group.');
        return;
      }
      const uniqueIds = new Set(roomAssignments.map((a) => a.roomId));
      if (uniqueIds.size !== roomAssignments.length) {
        showToast('error', 'The same physical room cannot be assigned to two rooms.');
        return;
      }
    } else if (!checkInForm.roomId) {
      showToast('error', 'Please select a clean available room for check-in.');
      return;
    }

    if (isSimplifiedGuestMode && !checkInForm.passportOrId.trim()) {
      showToast('error', 'Primary guest NIC or Passport number is required.');
      return;
    }

    setCheckingIn(true);
    try {
      const cleanedExtras = checkInAdditionalIds
        .map((item) => ({
          idNumber: item.idNumber.trim(),
          guestName: item.guestName?.trim() || undefined,
        }))
        .filter((item) => item.idNumber.length > 0);

      await pmsApi.checkIn(
        selectedResForCheckIn.id,
        roomAssignments ? roomAssignments[0].roomId : checkInForm.roomId,
        {
          passportOrId: checkInForm.passportOrId,
          nationality: isSimplifiedGuestMode ? undefined : checkInForm.nationality,
          phone: checkInForm.phone,
          email: checkInForm.email,
          homeAddress: checkInForm.homeAddress.trim() || undefined,
          specialRequests: checkInForm.specialRequests,
          additionalGuestIds: isSimplifiedGuestMode ? cleanedExtras : undefined,
          roomAssignments,
        },
      );
      setCheckInModalOpen(false);
      await fetchOverview();
      showToast(
        'success',
        `${selectedResForCheckIn.guest?.fullName || 'Guest'} checked in successfully.`,
      );
      await openFolioModal(selectedResForCheckIn.id);
    } catch (err: unknown) {
      showToast('error', 'Check-in failed: ' + getErrorMessage(err));
    } finally {
      setCheckingIn(false);
    }
  };

  const handleOpenMoveRoom = (reservation: FrontDeskReservation, reservationRoomId?: string) => {
    setMoveRoomModalRes(reservation);
    setMoveRoomSlotId(reservationRoomId);
    setMoveRoomForm({ targetRoomId: '', reason: '', adjustRate: true });
  };

  const handleExecuteMoveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveRoomModalRes || !moveRoomForm.targetRoomId) return;
    setMovingRoom(true);
    try {
      await pmsApi.moveRoom(moveRoomModalRes.id, {
        ...moveRoomForm,
        reservationRoomId: moveRoomSlotId,
      });
      const movedId = moveRoomModalRes.id;
      setMoveRoomModalRes(null);
      setMoveRoomSlotId(undefined);
      await fetchOverview();
      if (folioModalOpen && activeFolioResIdRef.current === movedId) {
        await refreshActiveFolio(movedId);
      }
      showToast('success', 'Guest moved to new room; previous room flagged DIRTY.');
    } catch (err: unknown) {
      showToast('error', 'Room move failed: ' + getErrorMessage(err));
    } finally {
      setMovingRoom(false);
    }
  };

  const handleOpenAdjustDates = (reservation: FrontDeskReservation) => {
    setAdjustDatesModalRes(reservation);
    setAdjustDatesForm({
      checkOutDate: reservation.checkOutDate || '',
      checkOutTime: reservation.checkOutTime || '11:00',
      customTotalAmount: '',
      reason: '',
    });
  };

  const handleExecuteAdjustDates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustDatesModalRes || !adjustDatesForm.checkOutDate) return;
    setAdjustingDates(true);
    try {
      await pmsApi.adjustStayDates(adjustDatesModalRes.id, {
        checkOutDate: adjustDatesForm.checkOutDate,
        checkOutTime: adjustDatesForm.checkOutTime || undefined,
        customTotalAmount:
          adjustDatesForm.customTotalAmount.trim() !== ''
            ? Number(adjustDatesForm.customTotalAmount)
            : undefined,
        reason: adjustDatesForm.reason,
      });
      const resId = adjustDatesModalRes.id;
      setAdjustDatesModalRes(null);
      await fetchOverview();
      if (folioModalOpen && activeFolioResIdRef.current === resId) {
        await refreshActiveFolio(resId);
      }
      showToast('success', 'Stay dates and folio charges updated.');
    } catch (err: unknown) {
      showToast('error', 'Stay adjustment failed: ' + getErrorMessage(err));
    } finally {
      setAdjustingDates(false);
    }
  };

  const handleArrivalStatusAction = async (
    res: FrontDeskReservation,
    action: 'CANCEL' | 'NO_SHOW',
  ) => {
    const label = action === 'NO_SHOW' ? 'No-Show' : 'Cancelled';
    if (
      !confirm(
        `Mark booking #${res.reservationNumber} (${res.guest?.fullName || 'Guest'}) as ${label}?`,
      )
    ) {
      return;
    }
    try {
      if (action === 'NO_SHOW') {
        await pmsApi.markNoShow(res.id, 'Marked No-Show at Front Desk');
      } else {
        await pmsApi.cancelReservation(res.id, 'Cancelled at Front Desk');
      }
      await fetchOverview();
      showToast('success', `Booking #${res.reservationNumber} marked as ${label}.`);
    } catch (err: unknown) {
      showToast('error', getErrorMessage(err, `Failed to mark ${label}`));
    }
  };

  const reservations = overview?.reservations || [];
  const availableRooms = overview?.rooms || [];
  const kpis = overview?.kpis || {};
  const currency = overview?.property?.currency || 'LKR';
  const todayDate = overview?.todayDate || new Date().toISOString().split('T')[0];

  const applyCommonFilters = (list: FrontDeskReservation[]) => {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((r) => {
      if (q) {
        const match =
          r.reservationNumber?.toLowerCase().includes(q) ||
          r.guest?.fullName?.toLowerCase().includes(q) ||
          r.guest?.phone?.toLowerCase().includes(q) ||
          r.guest?.passportOrId?.toLowerCase().includes(q) ||
          r.room?.roomNumber?.toLowerCase().includes(q) ||
          r.roomType?.name?.toLowerCase().includes(q);
        if (!match) return false;
      }

      if (sourceFilter === 'DIRECT' && r.source !== 'DIRECT') return false;
      if (sourceFilter === 'WALK_IN' && r.source !== 'WALK_IN') return false;
      if (sourceFilter === 'OTA' && (r.source === 'DIRECT' || r.source === 'WALK_IN')) return false;

      if (balanceFilter !== 'ALL') {
        const bal = Number(r.folio?.balanceDue ?? 0);
        if (balanceFilter === 'BALANCE_DUE' && bal <= 0.05) return false;
        if (balanceFilter === 'SETTLED' && bal > 0.05) return false;
      }

      return true;
    });
  };

  const inHouseGuests = applyCommonFilters(
    reservations.filter((r) => r.status === 'CHECKED_IN'),
  );
  const arrivalGuests = applyCommonFilters(
    reservations.filter((r) => r.status === 'CONFIRMED'),
  );
  const departureGuests = applyCommonFilters(
    reservations.filter(
      (r) => r.status === 'CHECKED_IN' && r.checkOutDate && r.checkOutDate <= todayDate,
    ),
  );
  const historyGuests = applyCommonFilters(
    reservations.filter(
      (r) => r.status === 'CHECKED_OUT' || r.status === 'NO_SHOW' || r.status === 'CANCELLED',
    ),
  );

  // Room grouping for Check-In Modal
  const readyMatchingRooms = selectedResForCheckIn
    ? availableRooms.filter(
        (r) =>
          (r.status === 'AVAILABLE' || r.id === selectedResForCheckIn.roomId) &&
          r.roomTypeId === selectedResForCheckIn.roomTypeId &&
          (r.cleanlinessStatus === 'CLEAN' || r.cleanlinessStatus === 'INSPECTED'),
      )
    : [];
  const readyOtherTierRooms = selectedResForCheckIn
    ? availableRooms.filter(
        (r) =>
          (r.status === 'AVAILABLE' || r.id === selectedResForCheckIn.roomId) &&
          r.roomTypeId !== selectedResForCheckIn.roomTypeId &&
          (r.cleanlinessStatus === 'CLEAN' || r.cleanlinessStatus === 'INSPECTED'),
      )
    : [];
  const dirtyAvailableRooms = selectedResForCheckIn
    ? availableRooms.filter(
        (r) =>
          (r.status === 'AVAILABLE' || r.id === selectedResForCheckIn.roomId) &&
          (r.cleanlinessStatus === 'DIRTY' || r.cleanlinessStatus === 'IN_CLEANING'),
      )
    : [];

  const moveTargetRooms = moveRoomModalRes
    ? availableRooms.filter(
        (r) =>
          r.id !== moveRoomModalRes.roomId &&
          r.status === 'AVAILABLE' &&
          (r.cleanlinessStatus === 'CLEAN' || r.cleanlinessStatus === 'INSPECTED'),
      )
    : [];

  return (
    <DashboardLayout>
      <div className={`space-y-6 ${folioModalOpen ? 'print:hidden' : ''}`}>
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0] mb-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00C48C] animate-pulse"></span>
              Live Front Desk & Guest Ledger ({todayDate})
            </div>
            <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
              Front Desk & Folio Operations
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Execute arrivals & walk-ins, manage guest folios, adjust stays, and export daily hotel information sheets.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('DAILY_SHEET')}
              className={`flex items-center gap-1.5 px-3 py-2 border text-xs font-bold rounded-xl transition shadow-2xs ${
                activeTab === 'DAILY_SHEET'
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#00C48C]" />
              <span>Daily Info Sheet</span>
            </button>
            <button
              type="button"
              onClick={() => setWalkInOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold rounded-xl transition shadow-xs"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Walk-In Check-In</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchOverview()}
              className="flex items-center gap-1.5 px-3 py-2 bg-white border border-[#CBD5E1] text-[#334155] text-xs font-bold rounded-xl hover:bg-[#F8FAFC] transition shadow-2xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00C48C]' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between print:hidden ${
              feedback.type === 'success'
                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#00C48C] shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 5 Industry-Grade KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 print:hidden">
          <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">
                Arrivals Today
              </span>
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <DoorOpen className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono text-[#0F172A]">
              {kpis.arrivalsToday ?? 0}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1 flex items-center gap-1.5">
              <span>{arrivalGuests.length} total pending</span>
              {(kpis.overdueArrivals ?? 0) > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                  {kpis.overdueArrivals} overdue
                </span>
              )}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">
                Departures Today
              </span>
              <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <LogOut className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono text-[#0F172A]">
              {kpis.departuresToday ?? 0}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1 flex items-center gap-1.5">
              <span>Scheduled out</span>
              {(kpis.overdueDepartures ?? 0) > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 font-bold text-[10px]">
                  {kpis.overdueDepartures} overdue
                </span>
              )}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">
                In-House & Occupancy
              </span>
              <div className="w-8 h-8 rounded-xl bg-[#ECFDF5] text-[#00C48C] flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono text-[#0F172A]">
              {kpis.occupancyRate ?? 0}%{' '}
              <span className="text-xs font-semibold text-[#64748B]">
                ({kpis.occupiedRooms ?? 0}/{kpis.totalRooms ?? 0})
              </span>
            </div>
            <div className="text-[11px] text-[#64748B] mt-1">
              {kpis.inHouseReservations ?? 0} stays · {kpis.inHouseGuestsCount ?? 0} pax in-house
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">
                Open Guest Ledger
              </span>
              <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-lg font-extrabold font-mono text-[#0F172A] truncate">
              {formatMoney(kpis.openGuestLedgerBalance ?? 0, currency)}
            </div>
            <div className="text-[11px] text-[#00C48C] font-semibold mt-1 font-mono">
              Today Paid: {formatMoney(kpis.todayPaymentsTotal ?? 0, currency)}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">
                Ready Clean Rooms
              </span>
              <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
                <BedDouble className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono text-[#00C48C]">
              {kpis.availableReadyRooms ?? 0}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1">
              {kpis.dirtyRooms ?? 0} dirty / in-cleaning
            </div>
          </div>
        </div>

        {/* Navigation Tabs (Standardized Underline Style) */}
        <div className="flex border-b border-[#E2E8F0] gap-1 overflow-x-auto print:hidden">
          <button
            type="button"
            onClick={() => setActiveTab('IN_HOUSE')}
            className={`flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition mb-[-2px] whitespace-nowrap ${
              activeTab === 'IN_HOUSE'
                ? 'border-[#00C48C] text-[#00C48C]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Key className="w-4 h-4" />
            <span>Currently In-House ({inHouseGuests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ARRIVALS')}
            className={`flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition mb-[-2px] whitespace-nowrap ${
              activeTab === 'ARRIVALS'
                ? 'border-[#00C48C] text-[#00C48C]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <DoorOpen className="w-4 h-4" />
            <span>Expected Arrivals ({arrivalGuests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('DEPARTURES')}
            className={`flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition mb-[-2px] whitespace-nowrap ${
              activeTab === 'DEPARTURES'
                ? 'border-[#00C48C] text-[#00C48C]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <LogOut className="w-4 h-4" />
            <span>Departures Due ({departureGuests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={`flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition mb-[-2px] whitespace-nowrap ${
              activeTab === 'HISTORY'
                ? 'border-[#00C48C] text-[#00C48C]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Checked-Out & Past ({historyGuests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('DAILY_SHEET')}
            className={`flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition mb-[-2px] whitespace-nowrap ${
              activeTab === 'DAILY_SHEET'
                ? 'border-[#00C48C] text-[#00C48C]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Daily Information Sheet</span>
          </button>

          {isCommissionEnabled && (
            <button
              type="button"
              onClick={() => setActiveTab('COMMISSIONS')}
              className={`flex items-center gap-2 px-4 py-3 text-xs font-bold border-b-2 transition mb-[-2px] whitespace-nowrap ${
                activeTab === 'COMMISSIONS'
                  ? 'border-[#00C48C] text-[#00C48C]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Coins className="w-4 h-4" />
              <span>Commissions</span>
            </button>
          )}
        </div>

        {/* Search & Filter Bar */}
        {activeTab !== 'DAILY_SHEET' && activeTab !== 'COMMISSIONS' && (
          <div className="bg-white p-3.5 rounded-2xl border border-[#E2E8F0] shadow-xs flex flex-col md:flex-row items-center justify-between gap-3 print:hidden">
            <div className="relative w-full md:w-96">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search guest name, booking #, room #, phone, passport..."
                className="w-full pl-9 pr-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:border-[#00C48C]"
              />
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto flex-wrap">
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
                className="px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-semibold text-[#334155] focus:outline-none focus:border-[#00C48C]"
              >
                <option value="ALL">All Sources</option>
                <option value="DIRECT">Direct Bookings</option>
                <option value="WALK_IN">Walk-In Guests</option>
                <option value="OTA">OTA Channels</option>
              </select>

              <select
                value={balanceFilter}
                onChange={(e) => setBalanceFilter(e.target.value as BalanceFilter)}
                className="px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-semibold text-[#334155] focus:outline-none focus:border-[#00C48C]"
              >
                <option value="ALL">All Balances</option>
                <option value="BALANCE_DUE">With Balance Due</option>
                <option value="SETTLED">Settled / Zero Balance</option>
              </select>
            </div>
          </div>
        )}

        {/* Tab 1: Currently In-House */}
        {activeTab === 'IN_HOUSE' && (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] uppercase font-bold text-[10px] tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-5 py-3.5">Room</th>
                    <th className="px-5 py-3.5">Guest Name</th>
                    <th className="px-5 py-3.5">Booking & Source</th>
                    <th className="px-5 py-3.5">Stay Dates</th>
                    <th className="px-5 py-3.5 text-right">Folio Balance</th>
                    <th className="px-5 py-3.5 text-right">Front Desk Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] font-medium text-[#334155]">
                  {inHouseGuests.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-[#94A3B8]">
                        No in-house guests matching your criteria.
                      </td>
                    </tr>
                  ) : (
                    inHouseGuests.map((res) => {
                      const bal = Number(res.folio?.balanceDue ?? 0);
                      const isOverdueOut = res.checkOutDate && res.checkOutDate < todayDate;
                      return (
                        <tr key={res.id} className="hover:bg-[#F8FAFC] transition">
                          <td className="px-5 py-3.5">
                            {(() => {
                              const roomNums = getReservationRoomNumbers(res);
                              const roomsCount = getReservationRoomsCount(res);
                              return (
                                <>
                                  <div className="flex items-center gap-1 flex-wrap">
                                    {roomNums.length > 0 ? (
                                      roomNums.map((num) => (
                                        <span
                                          key={num}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#ECFDF5] text-[#00C48C] font-mono font-bold text-xs border border-[#A7F3D0]"
                                        >
                                          #{num}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#ECFDF5] text-[#00C48C] font-mono font-bold text-xs border border-[#A7F3D0]">
                                        #—
                                      </span>
                                    )}
                                    {roomsCount > 1 && (
                                      <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[9.5px] font-bold">
                                        {roomsCount} ROOMS
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-[#64748B] mt-1">
                                    {roomsCount > 1 && res.reservationRooms
                                      ? Array.from(
                                          new Set(
                                            res.reservationRooms
                                              .map((rr) => rr.roomType?.name)
                                              .filter(Boolean),
                                          ),
                                        ).join(' + ') || res.roomType?.name
                                      : res.roomType?.name}
                                  </div>
                                </>
                              );
                            })()}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                              <span>{res.guest?.fullName}</span>
                              {res.guest?.vipLevel && res.guest.vipLevel !== 'STANDARD' && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                                  {res.guest.vipLevel}
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] text-[#64748B]">
                              {res.guest?.phone || res.guest?.email || 'No contact'}
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="font-mono text-[11px] font-bold text-[#0F172A]">
                              #{res.reservationNumber}
                            </div>
                            <div className="text-[10px] text-[#64748B]">
                              {res.folio?.folioNumber || '—'} · {res.source}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 font-mono text-[11px] text-[#0F172A]">
                            <div>{formatStayWindow(res)}</div>
                            <div className="text-[10px] text-[#64748B] flex items-center gap-1.5 mt-0.5">
                              <span>{formatStayDuration(res)}</span>
                              {res.stayType === 'SHORT_STAY' && (
                                <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 font-bold">
                                  DAY-USE
                                </span>
                              )}
                              {isOverdueOut && (
                                <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 font-bold">
                                  OVERDUE OUT
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div
                              className={`font-mono font-extrabold text-xs ${
                                bal > 0.05
                                  ? 'text-rose-600'
                                  : bal < -0.05
                                  ? 'text-amber-600'
                                  : 'text-[#00C48C]'
                              }`}
                            >
                              {formatMoney(bal, currency)}
                            </div>
                            <div className="text-[10px] text-[#64748B]">
                              {res.folio?.status || 'OPEN'}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenMoveRoom(res)}
                                title="Move / Upgrade Room"
                                className="p-1.5 rounded-lg border border-[#E2E8F0] hover:bg-white text-[#475569] hover:text-blue-600"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenAdjustDates(res)}
                                title="Extend / Shorten Stay"
                                className="p-1.5 rounded-lg border border-[#E2E8F0] hover:bg-white text-[#475569] hover:text-purple-600"
                              >
                                <CalendarClock className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void openFolioModal(res.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00C48C] hover:bg-[#00B07D] text-white font-bold text-[11px] rounded-xl transition shadow-xs"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                                <span>Manage Folio</span>
                              </button>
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
        )}

        {/* Tab 2: Expected Arrivals */}
        {activeTab === 'ARRIVALS' && (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] uppercase font-bold text-[10px] tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-5 py-3.5">Booking #</th>
                    <th className="px-5 py-3.5">Arriving Guest</th>
                    <th className="px-5 py-3.5">Arrival → Departure</th>
                    <th className="px-5 py-3.5">Requested Tier</th>
                    <th className="px-5 py-3.5 text-right">Deposit Paid</th>
                    <th className="px-5 py-3.5 text-right">Front Desk Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] font-medium text-[#334155]">
                  {arrivalGuests.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-[#94A3B8]">
                        No arriving reservations pending check-in.
                      </td>
                    </tr>
                  ) : (
                    arrivalGuests.map((res) => {
                      const isToday = res.checkInDate === todayDate;
                      const isOverdue = res.checkInDate && res.checkInDate < todayDate;
                      return (
                        <tr key={res.id} className="hover:bg-[#F8FAFC] transition">
                          <td className="px-5 py-3.5">
                            <div className="font-mono text-[11px] font-bold text-[#0F172A]">
                              #{res.reservationNumber}
                            </div>
                            <div className="text-[10px] text-[#64748B]">{res.source}</div>
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="font-bold text-[#0F172A]">{res.guest?.fullName}</div>
                            <div className="text-[10.5px] text-[#64748B]">
                              {res.guest?.phone || res.guest?.nationality || 'International'}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 font-mono text-[11px] text-[#0F172A]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{formatStayWindow(res)}</span>
                              {res.stayType === 'SHORT_STAY' && (
                                <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 text-[9.5px] font-bold">
                                  SHORT STAY
                                </span>
                              )}
                              {isToday && (
                                <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 text-[9.5px] font-bold">
                                  TODAY
                                </span>
                              )}
                              {isOverdue && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[9.5px] font-bold">
                                  OVERDUE
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[#64748B]">
                              {formatStayDuration(res)} ·{' '}
                              {res.adultsCount}A/{res.childrenCount}C
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            {(() => {
                              const roomNums = getReservationRoomNumbers(res);
                              const roomsCount = getReservationRoomsCount(res);
                              return (
                                <>
                                  <div className="font-semibold text-[#0F172A] flex items-center gap-1.5 flex-wrap">
                                    <span>
                                      {roomsCount > 1 && res.reservationRooms
                                        ? Array.from(
                                            new Set(
                                              res.reservationRooms
                                                .map((rr) => rr.roomType?.name)
                                                .filter(Boolean),
                                            ),
                                          ).join(' + ') || res.roomType?.name
                                        : res.roomType?.name}
                                    </span>
                                    {roomsCount > 1 && (
                                      <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-700 text-[9.5px] font-bold">
                                        {roomsCount} ROOMS
                                      </span>
                                    )}
                                  </div>
                                  {roomNums.length > 0 && (
                                    <div className="text-[10px] text-[#00C48C] font-mono">
                                      Pre-assigned {roomNums.map((n) => `#${n}`).join(', ')}
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono font-bold text-[#00C48C]">
                            <div>{formatMoney(res.depositPaid || 0, currency)}</div>
                            {Number(res.depositPaid || 0) > 0 && res.depositPaymentMethod && (
                              <div className="text-[9.5px] font-sans font-bold text-[#64748B]">
                                {res.depositPaymentMethod === 'BANK_TRANSFER'
                                  ? 'Bank Transfer'
                                  : res.depositPaymentMethod}
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleArrivalStatusAction(res, 'NO_SHOW')}
                                className="px-2 py-1.5 rounded-lg border border-[#E2E8F0] hover:bg-amber-50 hover:border-amber-200 text-[10.5px] font-semibold text-[#64748B] hover:text-amber-700"
                              >
                                No-Show
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleArrivalStatusAction(res, 'CANCEL')}
                                title="Cancel Reservation"
                                className="p-1.5 rounded-lg border border-[#E2E8F0] hover:bg-rose-50 hover:border-rose-200 text-[#64748B] hover:text-rose-600"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openCheckInModal(res)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00C48C] hover:bg-[#00B07D] text-white font-bold text-[11px] rounded-xl transition shadow-xs"
                              >
                                <Key className="w-3.5 h-3.5" />
                                <span>Check-In</span>
                              </button>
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
        )}

        {/* Tab 3: Departures Today & Overdue */}
        {activeTab === 'DEPARTURES' && (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] uppercase font-bold text-[10px] tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-5 py-3.5">Room</th>
                    <th className="px-5 py-3.5">Guest Name</th>
                    <th className="px-5 py-3.5">Booking / Folio</th>
                    <th className="px-5 py-3.5">Check-Out Date</th>
                    <th className="px-5 py-3.5 text-right">Balance Due</th>
                    <th className="px-5 py-3.5">Readiness</th>
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] font-medium text-[#334155]">
                  {departureGuests.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-[#94A3B8]">
                        No departures due today or overdue.
                      </td>
                    </tr>
                  ) : (
                    departureGuests.map((res) => {
                      const bal = Number(res.folio?.balanceDue ?? 0);
                      const ready = Math.abs(bal) <= 0.05;
                      const isOverdue = res.checkOutDate < todayDate;
                      return (
                        <tr key={res.id} className="hover:bg-[#F8FAFC] transition">
                          <td className="px-5 py-3.5 font-mono font-bold text-[#0F172A]">
                            {(() => {
                              const roomNums = getReservationRoomNumbers(res);
                              return roomNums.length > 0
                                ? roomNums.map((n) => `#${n}`).join(', ')
                                : `#${res.room?.roomNumber || '—'}`;
                            })()}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="font-bold text-[#0F172A]">{res.guest?.fullName}</div>
                            <div className="text-[10.5px] text-[#64748B]">
                              {res.guest?.phone || '—'}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 font-mono text-[11px]">
                            #{res.reservationNumber} · {res.folio?.folioNumber || '—'}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-[11px]">
                            {res.checkOutDate}
                            {res.checkOutTime && (
                              <span className="ml-1 text-[#00C48C] font-bold">
                                {formatTime12h(res.checkOutTime)}
                              </span>
                            )}
                            {res.stayType === 'SHORT_STAY' && (
                              <span className="ml-1.5 px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 text-[9.5px] font-bold">
                                SHORT STAY
                              </span>
                            )}
                            {isOverdue && (
                              <span className="ml-1.5 px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[9.5px] font-bold">
                                OVERDUE
                              </span>
                            )}
                          </td>
                          <td
                            className={`px-5 py-3.5 text-right font-mono font-extrabold ${
                              ready ? 'text-[#00C48C]' : 'text-rose-600'
                            }`}
                          >
                            {formatMoney(bal, currency)}
                          </td>
                          <td className="px-5 py-3.5">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                ready
                                  ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {ready ? 'Ready for Check-Out' : 'Settlement Required'}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => void openFolioModal(res.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00C48C] hover:bg-[#00B07D] text-white font-bold text-[11px] rounded-xl transition shadow-xs"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              <span>{ready ? 'Check-Out' : 'Settle & Check-Out'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 4: Checked-Out & Past Reservations */}
        {activeTab === 'HISTORY' && (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] uppercase font-bold text-[10px] tracking-wider border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-5 py-3.5">Booking / Folio</th>
                    <th className="px-5 py-3.5">Guest</th>
                    <th className="px-5 py-3.5">Room & Tier</th>
                    <th className="px-5 py-3.5">Stay Dates</th>
                    <th className="px-5 py-3.5 text-right">Final Total</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Folio Statement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] font-medium text-[#334155]">
                  {historyGuests.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-[#94A3B8]">
                        No checked-out or closed stays found.
                      </td>
                    </tr>
                  ) : (
                    historyGuests.map((res) => (
                      <tr key={res.id} className="hover:bg-[#F8FAFC] transition">
                        <td className="px-5 py-3.5 font-mono text-[11px]">
                          <div className="font-bold text-[#0F172A]">#{res.reservationNumber}</div>
                          <div className="text-[10px] text-[#64748B]">
                            {res.folio?.folioNumber || 'No folio'}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="font-bold text-[#0F172A]">{res.guest?.fullName}</div>
                          <div className="text-[10.5px] text-[#64748B]">{res.source}</div>
                        </td>
                        <td className="px-5 py-3.5">
                          {(() => {
                            const roomNums = getReservationRoomNumbers(res);
                            const roomsCount = getReservationRoomsCount(res);
                            return (
                              <>
                                {roomNums.length > 0
                                  ? roomNums.map((n) => `#${n}`).join(', ')
                                  : '—'}{' '}
                                · {res.roomType?.name}
                                {roomsCount > 1 && (
                                  <span className="ml-1.5 px-1.5 py-0.2 rounded bg-purple-100 text-purple-700 text-[9.5px] font-bold">
                                    {roomsCount} ROOMS
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-[11px]">
                          <div>{formatStayWindow(res)}</div>
                          <div className="text-[10px] text-[#64748B]">{formatStayDuration(res)}</div>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-bold text-[#0F172A]">
                          {formatMoney(
                            res.folio?.totalCharges ?? res.totalAmount ?? 0,
                            currency,
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              res.status === 'CHECKED_OUT'
                                ? 'bg-slate-100 text-slate-700 border border-slate-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {res.status}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {res.folio ? (
                            <button
                              type="button"
                              onClick={() => void openFolioModal(res.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F172A] font-bold text-[11px] rounded-xl"
                            >
                              <Receipt className="w-3.5 h-3.5 text-[#00C48C]" />
                              <span>View / Print Folio</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#94A3B8]">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 5: Daily Information Sheet */}
        {activeTab === 'DAILY_SHEET' && (
          <DailyInfoSheetTab
            defaultDate={todayDate}
            onOpenFolio={(resId) => void openFolioModal(resId)}
          />
        )}

        {/* Tab 6: Booking Commissions (Opt-In Module) */}
        {activeTab === 'COMMISSIONS' && isCommissionEnabled && (
          <CommissionsTab
            fallbackCurrency={currency}
            onFeedback={showToast}
            onReloadOverview={fetchOverview}
          />
        )}
      </div>

      {/* Modal: Walk-In Direct Check-In */}
      <WalkInCheckInModal
        open={walkInOpen}
        rooms={availableRooms}
        currency={currency}
        todayDate={todayDate}
        onClose={() => setWalkInOpen(false)}
        onSuccess={async (reservationId) => {
          setWalkInOpen(false);
          await fetchOverview();
          showToast('success', 'Walk-in guest checked in and folio opened.');
          await openFolioModal(reservationId);
        }}
      />

      {/* Modal: Check-In Guest (with Registration Verification) */}
      {checkInModalOpen && selectedResForCheckIn && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setCheckInModalOpen(false);
          }}
          className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#F1F5F9] mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#00C48C]/10 text-[#00C48C] flex items-center justify-center">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    Front Desk Check-In & Registration
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    Verify guest ID, assign clean room, and open guest lodging folio.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCheckInModalOpen(false)}
                className="text-[#94A3B8] hover:text-[#0F172A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] space-y-1 mb-4 text-xs">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Guest:</span>
                <span className="font-bold text-[#0F172A]">
                  {selectedResForCheckIn.guest?.fullName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Booking Ref:</span>
                <span className="font-mono font-bold text-[#0F172A]">
                  #{selectedResForCheckIn.reservationNumber} ({selectedResForCheckIn.source})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Stay Duration:</span>
                <span className="font-semibold text-[#0F172A]">
                  {formatStayWindow(selectedResForCheckIn)} ({formatStayDuration(selectedResForCheckIn)})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Booked Room Tier:</span>
                <span className="font-bold text-[#00C48C]">
                  {selectedResForCheckIn.roomType?.name}
                </span>
              </div>
            </div>

            <form onSubmit={handleExecuteCheckIn} className="space-y-3.5">
              {(() => {
                const pendingSlots = (selectedResForCheckIn.reservationRooms || []).filter(
                  (rr) => rr.status === 'CONFIRMED',
                );
                const isGroupCheckIn =
                  pendingSlots.length > 1 ||
                  (selectedResForCheckIn.reservationRooms || []).length > 1;

                if (isGroupCheckIn && pendingSlots.length > 0) {
                  return (
                    <div className="p-3 rounded-xl bg-purple-50/50 border border-purple-200 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-purple-900">
                          Assign Clean Rooms ({pendingSlots.length} Pending)
                        </span>
                        <span className="text-[10px] text-purple-700 font-semibold">
                          Leave blank to check in later
                        </span>
                      </div>
                      {pendingSlots.map((slot, idx) => {
                        const pickedElsewhere = new Set(
                          Object.entries(checkInRoomAssignments)
                            .filter(([slotId, rid]) => slotId !== slot.id && Boolean(rid))
                            .map(([, rid]) => rid),
                        );
                        const readyForSlot = availableRooms.filter(
                          (r) =>
                            (r.status === 'AVAILABLE' || r.id === slot.roomId) &&
                            (r.cleanlinessStatus === 'CLEAN' || r.cleanlinessStatus === 'INSPECTED') &&
                            !pickedElsewhere.has(r.id),
                        );
                        const matchingTier = readyForSlot.filter(
                          (r) => r.roomTypeId === slot.roomTypeId,
                        );
                        const otherTier = readyForSlot.filter(
                          (r) => r.roomTypeId !== slot.roomTypeId,
                        );
                        return (
                          <div
                            key={slot.id}
                            className="p-2.5 rounded-xl bg-white border border-purple-200/80 space-y-1.5"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold text-[#0F172A]">
                                Room {idx + 1} · {slot.roomType?.name || 'Standard'}
                              </span>
                              <span className="font-mono text-[#64748B]">
                                {formatMoney(slot.totalAmount, currency)}
                              </span>
                            </div>
                            <select
                              value={checkInRoomAssignments[slot.id] || ''}
                              onChange={(e) =>
                                setCheckInRoomAssignments((prev) => ({
                                  ...prev,
                                  [slot.id]: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-bold focus:outline-none focus:border-[#00C48C]"
                            >
                              <option value="">-- Skip for now / Assign Clean Room --</option>
                              {matchingTier.length > 0 && (
                                <optgroup label={`Booked Tier (${slot.roomType?.name || ''})`}>
                                  {matchingTier.map((room) => (
                                    <option key={room.id} value={room.id}>
                                      Room #{room.roomNumber} · Floor {room.floor} · [{room.cleanlinessStatus}]
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {otherTier.length > 0 && (
                                <optgroup label="Other Available Room Tiers">
                                  {otherTier.map((room) => (
                                    <option key={room.id} value={room.id}>
                                      Room #{room.roomNumber} ({room.roomType?.name}) · Floor {room.floor} · [{room.cleanlinessStatus}]
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  );
                }

                return (
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">
                      Select Physical Room *
                    </label>
                    <select
                      required
                      value={checkInForm.roomId}
                      onChange={(e) => setCheckInForm({ ...checkInForm, roomId: e.target.value })}
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-bold focus:outline-none focus:border-[#00C48C]"
                    >
                      <option value="">-- Choose Clean Available Room --</option>
                      {readyMatchingRooms.length > 0 && (
                        <optgroup label={`Booked Tier (${selectedResForCheckIn.roomType?.name || ''})`}>
                          {readyMatchingRooms.map((room) => (
                            <option key={room.id} value={room.id}>
                              Room #{room.roomNumber} · Floor {room.floor} · [{room.cleanlinessStatus}]
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {readyOtherTierRooms.length > 0 && (
                        <optgroup label="Other Available Room Tiers">
                          {readyOtherTierRooms.map((room) => (
                            <option key={room.id} value={room.id}>
                              Room #{room.roomNumber} ({room.roomType?.name}) · Floor {room.floor} · [
                              {room.cleanlinessStatus}]
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {dirtyAvailableRooms.length > 0 && (
                        <optgroup label="Needs Housekeeping First (Blocked)">
                          {dirtyAvailableRooms.map((room) => (
                            <option key={room.id} value={room.id} disabled>
                              Room #{room.roomNumber} ({room.roomType?.name}) — [{room.cleanlinessStatus}]
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    {readyMatchingRooms.length === 0 && readyOtherTierRooms.length === 0 && (
                      <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 shrink-0 text-amber-600" />
                        <span>
                          No CLEAN or INSPECTED rooms are currently available. Please mark a room CLEAN in Housekeeping first.
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {isSimplifiedGuestMode ? (
                <AdditionalGuestIdsSection
                  primaryId={checkInForm.passportOrId}
                  onPrimaryIdChange={(val) =>
                    setCheckInForm({ ...checkInForm, passportOrId: val })
                  }
                  totalGuests={Math.max(
                    1,
                    (selectedResForCheckIn.adultsCount || 1) +
                      (selectedResForCheckIn.childrenCount || 0),
                  )}
                  additionalIds={checkInAdditionalIds}
                  onAdditionalIdsChange={setCheckInAdditionalIds}
                />
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">
                      Passport / ID #
                    </label>
                    <input
                      type="text"
                      value={checkInForm.passportOrId}
                      onChange={(e) =>
                        setCheckInForm({ ...checkInForm, passportOrId: e.target.value })
                      }
                      placeholder="Verify at desk"
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">Nationality</label>
                    <input
                      type="text"
                      value={checkInForm.nationality}
                      onChange={(e) =>
                        setCheckInForm({ ...checkInForm, nationality: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">Phone</label>
                  <input
                    type="text"
                    value={checkInForm.phone}
                    onChange={(e) => setCheckInForm({ ...checkInForm, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">Email</label>
                  <input
                    type="email"
                    value={checkInForm.email}
                    onChange={(e) => setCheckInForm({ ...checkInForm, email: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Home Address</label>
                <input
                  type="text"
                  value={checkInForm.homeAddress}
                  onChange={(e) => setCheckInForm({ ...checkInForm, homeAddress: e.target.value })}
                  placeholder="e.g. No. 45, Main Street, Balangoda"
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Special Requests / Check-In Notes
                </label>
                <textarea
                  rows={2}
                  value={checkInForm.specialRequests}
                  onChange={(e) =>
                    setCheckInForm({ ...checkInForm, specialRequests: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-[#F1F5F9]">
                <button
                  type="button"
                  onClick={() => setCheckInModalOpen(false)}
                  className="px-4 py-2 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={checkingIn}
                  className="px-4 py-2 bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50"
                >
                  {checkingIn ? 'Checking In...' : 'Confirm Check-In'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Room Move / Upgrade */}
      {moveRoomModalRes && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoveRoomModalRes(null);
          }}
          className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-60"
        >
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#F1F5F9] mb-4">
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-blue-600" />
                <span>
                  Move / Upgrade Room — #{moveRoomModalRes.room?.roomNumber} (
                  {moveRoomModalRes.guest?.fullName})
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setMoveRoomModalRes(null)}
                className="text-[#94A3B8] hover:text-[#0F172A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleExecuteMoveRoom} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Target Clean Room *
                </label>
                <select
                  required
                  value={moveRoomForm.targetRoomId}
                  onChange={(e) =>
                    setMoveRoomForm({ ...moveRoomForm, targetRoomId: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-bold"
                >
                  <option value="">-- Choose Clean Available Room --</option>
                  {moveTargetRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      #{r.roomNumber} · {r.roomType?.name} ({formatMoney(r.roomType?.basePricePerNight, currency)}/nt) [{r.cleanlinessStatus}]
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#334155] font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={moveRoomForm.adjustRate}
                  onChange={(e) =>
                    setMoveRoomForm({ ...moveRoomForm, adjustRate: e.target.checked })
                  }
                  className="accent-[#00C48C]"
                />
                <span>Post room tier rate difference to folio (if tier changes)</span>
              </label>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Move Reason</label>
                <input
                  type="text"
                  value={moveRoomForm.reason}
                  onChange={(e) => setMoveRoomForm({ ...moveRoomForm, reason: e.target.value })}
                  placeholder="e.g. Guest requested ocean view / AC issue"
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMoveRoomModalRes(null)}
                  className="px-4 py-2 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={movingRoom || moveTargetRooms.length === 0}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl disabled:opacity-50"
                >
                  {movingRoom ? 'Moving...' : 'Confirm Room Move'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Extend / Shorten Stay Dates */}
      {adjustDatesModalRes && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdjustDatesModalRes(null);
          }}
          className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-60"
        >
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#F1F5F9] mb-4">
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-purple-600" />
                <span>Adjust Departure Date — {adjustDatesModalRes.guest?.fullName}</span>
              </h3>
              <button
                type="button"
                onClick={() => setAdjustDatesModalRes(null)}
                className="text-[#94A3B8] hover:text-[#0F172A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs mb-4 space-y-1">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Check-In:</span>
                <span className="font-mono font-bold">
                  {adjustDatesModalRes.checkInDate}
                  {adjustDatesModalRes.checkInTime
                    ? ` · ${formatTime12h(adjustDatesModalRes.checkInTime)}`
                    : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Current Check-Out:</span>
                <span className="font-mono font-bold">
                  {adjustDatesModalRes.checkOutDate}
                  {adjustDatesModalRes.checkOutTime
                    ? ` · ${formatTime12h(adjustDatesModalRes.checkOutTime)}`
                    : ''}{' '}
                  ({formatStayDuration(adjustDatesModalRes)})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Current Lodging Total:</span>
                <span className="font-mono font-bold">
                  {formatMoney(adjustDatesModalRes.totalAmount, currency)}
                </span>
              </div>
            </div>
            <form onSubmit={handleExecuteAdjustDates} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">
                    New Check-Out Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={adjustDatesForm.checkOutDate}
                    onChange={(e) =>
                      setAdjustDatesForm({ ...adjustDatesForm, checkOutDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">
                    New Check-Out Time
                  </label>
                  <input
                    type="time"
                    value={adjustDatesForm.checkOutTime}
                    onChange={(e) =>
                      setAdjustDatesForm({ ...adjustDatesForm, checkOutTime: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Custom New Total Lodging Amount (Optional)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={adjustDatesForm.customTotalAmount}
                  onChange={(e) =>
                    setAdjustDatesForm({ ...adjustDatesForm, customTotalAmount: e.target.value })
                  }
                  placeholder="Leave empty to auto-calculate"
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Reason</label>
                <input
                  type="text"
                  value={adjustDatesForm.reason}
                  onChange={(e) =>
                    setAdjustDatesForm({ ...adjustDatesForm, reason: e.target.value })
                  }
                  placeholder="e.g. Guest extended stay by 1 night"
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                />
              </div>
              <p className="text-[11px] text-[#64748B]">
                Incremental room charge, tax, and service charge (or early-departure credit) will be posted automatically to the active folio.
              </p>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustDatesModalRes(null)}
                  className="px-4 py-2 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustingDates}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-xl disabled:opacity-50"
                >
                  {adjustingDates ? 'Updating...' : 'Update Stay & Folio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Full Guest Folio Management */}
      <GuestFolioModal
        open={folioModalOpen}
        loading={loadingFolio}
        folio={activeFolio}
        fallbackCurrency={currency}
        canAdjustFolio={canAdjustFolio}
        onClose={handleCloseFolioModal}
        onRefreshFolio={refreshActiveFolio}
        onReloadOverview={fetchOverview}
        onOpenMoveRoom={(res, slotId) => handleOpenMoveRoom(res, slotId)}
        onOpenCheckIn={(res) => openCheckInModal(res)}
        onOpenAdjustDates={(res) => handleOpenAdjustDates(res)}
        onFeedback={showToast}
      />
    </DashboardLayout>
  );
}

export default function FrontDeskPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-xs text-[#64748B]">Loading Front Desk...</div>
      }
    >
      <FrontDeskContent />
    </Suspense>
  );
}
