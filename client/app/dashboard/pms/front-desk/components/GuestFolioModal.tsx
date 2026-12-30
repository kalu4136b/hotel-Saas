'use client';

import React, { useRef, useState } from 'react';
import { pmsApi, posApi } from '@/lib/api';
import { useTenantModule } from '@/lib/useTenantModule';
import { printA4Document } from '@/lib/print';
import {
  Plus,
  Minus,
  Printer,
  LogOut,
  X,
  RefreshCw,
  ArrowLeftRight,
  CalendarClock,
  Ban,
  Percent,
  RotateCcw,
  History,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertCircle,
  BedDouble,
  Key,
  UtensilsCrossed,
  Search,
  ChefHat,
  ReceiptText,
  Coins,
} from 'lucide-react';
import {
  FolioItemRecord,
  FrontDeskReservation,
  GuestFolioDetail,
  ReservationRoomRecord,
  formatMoney,
  formatDateTime,
  formatStayDuration,
  formatStayWindow,
  getReservationRoomNumbers,
  getErrorMessage,
} from './frontDeskUtils';

interface GuestFolioModalProps {
  open: boolean;
  loading: boolean;
  folio: GuestFolioDetail | null;
  fallbackCurrency?: string;
  canAdjustFolio: boolean;
  onClose: () => void;
  onRefreshFolio: (reservationId: string) => Promise<void>;
  onReloadOverview: () => Promise<void>;
  onOpenMoveRoom: (reservation: FrontDeskReservation, reservationRoomId?: string) => void;
  onOpenCheckIn?: (reservation: FrontDeskReservation) => void;
  onOpenAdjustDates: (reservation: FrontDeskReservation) => void;
  onFeedback: (type: 'success' | 'error', text: string) => void;
}

export default function GuestFolioModal({
  open,
  loading,
  folio,
  fallbackCurrency,
  canAdjustFolio,
  onClose,
  onRefreshFolio,
  onReloadOverview,
  onOpenMoveRoom,
  onOpenCheckIn,
  onOpenAdjustDates,
  onFeedback,
}: GuestFolioModalProps) {
  const isCommissionEnabled = useTenantModule('pms_referral_commissions');
  const folioPrintRef = useRef<HTMLDivElement>(null);
  const [postChargeOpen, setPostChargeOpen] = useState(false);
  const [chargeMode, setChargeMode] = useState<'POS_MENU' | 'CUSTOM'>('POS_MENU');
  const [newCharge, setNewCharge] = useState({
    chargeType: 'MINIBAR',
    description: 'Minibar Snacks & Beverages',
    quantity: 1,
    amount: 1500,
  });

  // POS Menu Picker State inside Post Charge Modal
  const [posProducts, setPosProducts] = useState<any[]>([]);
  const [posCategories, setPosCategories] = useState<any[]>([]);
  const [loadingPosMenu, setLoadingPosMenu] = useState(false);
  const [posSearch, setPosSearch] = useState('');
  const [posCategoryId, setPosCategoryId] = useState('');
  const [posCart, setPosCart] = useState<
    Array<{ productId: string; name: string; price: number; quantity: number }>
  >([]);
  const [posSendToKitchen, setPosSendToKitchen] = useState(true);
  const [posRoomId, setPosRoomId] = useState('');
  const [posNotes, setPosNotes] = useState('');

  const [postPaymentOpen, setPostPaymentOpen] = useState(false);
  const [newPayment, setNewPayment] = useState({
    paymentMethod: 'CARD',
    amount: 0,
    referenceNumber: '',
    notes: '',
  });

  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountForm, setDiscountForm] = useState({ amount: 0, reason: '' });

  const [refundOpen, setRefundOpen] = useState(false);
  const [refundForm, setRefundForm] = useState({
    paymentMethod: 'CASH',
    amount: 0,
    reason: '',
    referenceNumber: '',
  });

  const [voidTargetItem, setVoidTargetItem] = useState<FolioItemRecord | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const [auditOpen, setAuditOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const currency = folio?.property?.currency || fallbackCurrency || 'LKR';
  const isCheckedIn = folio?.reservation?.status === 'CHECKED_IN';
  const balance = Number(folio?.balanceDue || 0);
  const absBalance = Math.abs(balance);
  const canCheckOut = isCheckedIn && absBalance <= 0.05;
  const voidedSet = new Set<string>(folio?.voidedItemIds || []);

  const items = folio?.items || [];
  const payments = folio?.payments || [];
  const resRooms: ReservationRoomRecord[] = folio?.reservation?.reservationRooms || [];
  const isMultiRoom = resRooms.length > 1;
  const allRoomNums = getReservationRoomNumbers(folio?.reservation);
  const activeCheckedInRoomsCount = resRooms.filter((rr) => rr.status === 'CHECKED_IN').length;

  const activeItems = items.filter(
    (i) =>
      !voidedSet.has(i.id) &&
      !(typeof i.referenceId === 'string' && i.referenceId.startsWith('VOID:')),
  );

  const lodgingTaxTotal = activeItems
    .filter(
      (i) =>
        Number(i.amount) >= 0 &&
        (i.chargeType === 'ROOM_CHARGE' ||
          i.chargeType === 'TAX' ||
          i.referenceId?.startsWith('SVC-')),
    )
    .reduce((sum, i) => sum + Number(i.amount), 0);

  const posTotal = activeItems
    .filter(
      (i) =>
        Number(i.amount) >= 0 &&
        (i.chargeType === 'RESTAURANT_POS' || i.chargeType === 'ROOM_SERVICE'),
    )
    .reduce((sum, i) => sum + Number(i.amount), 0);

  const extrasTotal = activeItems
    .filter(
      (i) =>
        Number(i.amount) >= 0 &&
        i.chargeType !== 'ROOM_CHARGE' &&
        i.chargeType !== 'TAX' &&
        i.chargeType !== 'RESTAURANT_POS' &&
        i.chargeType !== 'ROOM_SERVICE' &&
        !i.referenceId?.startsWith('SVC-'),
    )
    .reduce((sum, i) => sum + Number(i.amount), 0);

  const adjustmentsTotal = activeItems
    .filter((i) => Number(i.amount) < 0)
    .reduce((sum, i) => sum + Number(i.amount), 0);

  const openPaymentModal = () => {
    setNewPayment({
      paymentMethod: 'CARD',
      amount: balance > 0 ? Number(balance.toFixed(2)) : 0,
      referenceNumber: '',
      notes: '',
    });
    setPostPaymentOpen(true);
  };

  const openRefundModal = () => {
    setRefundForm({
      paymentMethod: 'CASH',
      amount: balance < 0 ? Number(Math.abs(balance).toFixed(2)) : 0,
      reason: '',
      referenceNumber: '',
    });
    setRefundOpen(true);
  };

  const openPostChargeModal = async (initialMode: 'POS_MENU' | 'CUSTOM' = 'POS_MENU') => {
    setChargeMode(initialMode);
    setPosCart([]);
    setPosNotes('');
    setPosSearch('');
    setPosCategoryId('');
    setPosSendToKitchen(true);
    const checkedInSlots = (folio?.reservation?.reservationRooms || []).filter(
      (rr) => rr.status === 'CHECKED_IN' && rr.roomId,
    );
    setPosRoomId(checkedInSlots[0]?.roomId || folio?.room?.id || '');
    setPostChargeOpen(true);

    if (posProducts.length === 0) {
      setLoadingPosMenu(true);
      try {
        const [prods, cats] = await Promise.all([
          posApi.getProducts(),
          posApi.getCategories(),
        ]);
        setPosProducts(Array.isArray(prods) ? prods : []);
        setPosCategories(Array.isArray(cats) ? cats : []);
      } catch (err) {
        console.error('Failed to load POS menu for folio:', err);
      } finally {
        setLoadingPosMenu(false);
      }
    }
  };

  const addPosCartItem = (prod: any) => {
    setPosCart((prev) => {
      const existing = prev.find((i) => i.productId === prod.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === prod.id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          price: Number(prod.price || 0),
          quantity: 1,
        },
      ];
    });
  };

  const updatePosCartQty = (productId: string, delta: number) => {
    setPosCart((prev) =>
      prev
        .map((i) =>
          i.productId === productId ? { ...i, quantity: i.quantity + delta } : i,
        )
        .filter((i) => i.quantity > 0),
    );
  };

  const posCartSubtotal = posCart.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const posTaxRate = Number(folio?.property?.defaultTaxRate ?? 10);
  const posSvcRate = Number(folio?.property?.serviceChargeRate ?? 0);
  const posCartTax = Number(((posCartSubtotal * posTaxRate) / 100).toFixed(2));
  const posCartSvc = Number(((posCartSubtotal * posSvcRate) / 100).toFixed(2));
  const posCartGrandTotal = Number((posCartSubtotal + posCartTax + posCartSvc).toFixed(2));

  const filteredPosProducts = posProducts.filter((p) => {
    if (posCategoryId && p.categoryId !== posCategoryId) return false;
    if (posSearch.trim()) {
      const q = posSearch.trim().toLowerCase();
      return (
        p.name?.toLowerCase().includes(q) ||
        p.sku?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handlePostPosCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folio || posCart.length === 0) return;
    setSubmitting(true);
    try {
      const result = await pmsApi.postFolioPosCharge(folio.reservationId, {
        items: posCart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        roomId: posRoomId || undefined,
        sendToKitchen: posSendToKitchen,
        notes: posNotes.trim() || undefined,
      });
      setPostChargeOpen(false);
      setPosCart([]);
      await Promise.all([onRefreshFolio(folio.reservationId), onReloadOverview()]);
      onFeedback(
        'success',
        result?.kot?.kotNumber
          ? `Room Service #${result.order?.orderNumber} posted to folio & ${result.kot.kotNumber} sent to Kitchen!`
          : `Room Service #${result.order?.orderNumber} posted directly to guest folio.`,
      );
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Failed to post room-service POS items'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folio) return;
    setSubmitting(true);
    try {
      await pmsApi.postFolioCharge(folio.reservationId, {
        chargeType: newCharge.chargeType,
        description: newCharge.description,
        quantity: Number(newCharge.quantity) || 1,
        amount: Number(newCharge.amount),
      });
      setPostChargeOpen(false);
      await Promise.all([onRefreshFolio(folio.reservationId), onReloadOverview()]);
      onFeedback('success', 'In-room charge posted to folio.');
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Failed to post charge'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folio) return;
    setSubmitting(true);
    try {
      await pmsApi.postFolioPayment(folio.reservationId, {
        paymentMethod: newPayment.paymentMethod,
        amount: Number(newPayment.amount),
        referenceNumber: newPayment.referenceNumber || undefined,
        notes: newPayment.notes || undefined,
      });
      setPostPaymentOpen(false);
      setNewPayment((prev) => ({ ...prev, referenceNumber: '', notes: '' }));
      await Promise.all([onRefreshFolio(folio.reservationId), onReloadOverview()]);
      onFeedback('success', 'Folio payment recorded.');
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Payment settlement failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folio) return;
    setSubmitting(true);
    try {
      await pmsApi.applyFolioDiscount(folio.reservationId, {
        amount: Number(discountForm.amount),
        reason: discountForm.reason,
      });
      setDiscountOpen(false);
      setDiscountForm({ amount: 0, reason: '' });
      await Promise.all([onRefreshFolio(folio.reservationId), onReloadOverview()]);
      onFeedback('success', 'Discount / allowance applied to folio.');
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Failed to apply discount'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folio) return;
    setSubmitting(true);
    try {
      await pmsApi.postFolioRefund(folio.reservationId, {
        paymentMethod: refundForm.paymentMethod,
        amount: Number(refundForm.amount),
        reason: refundForm.reason,
        referenceNumber: refundForm.referenceNumber || undefined,
      });
      setRefundOpen(false);
      setRefundForm({ paymentMethod: 'CASH', amount: 0, reason: '', referenceNumber: '' });
      await Promise.all([onRefreshFolio(folio.reservationId), onReloadOverview()]);
      onFeedback('success', 'Guest refund recorded.');
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Failed to issue refund'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folio || !voidTargetItem) return;
    setSubmitting(true);
    try {
      await pmsApi.voidFolioItem(folio.reservationId, voidTargetItem.id, voidReason);
      setVoidTargetItem(null);
      setVoidReason('');
      await Promise.all([onRefreshFolio(folio.reservationId), onReloadOverview()]);
      onFeedback('success', 'Charge voided with offsetting ledger entry.');
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Failed to void item'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkCommissionPaid = async () => {
    if (!folio?.reservation) return;
    const nextStatus =
      folio.reservation.commissionStatus === 'PAID' ? 'PENDING' : 'PAID';
    setSubmitting(true);
    try {
      await pmsApi.updateReservationCommission(folio.reservationId, {
        commissionStatus: nextStatus,
      });
      await Promise.all([onRefreshFolio(folio.reservationId), onReloadOverview()]);
      onFeedback('success', `Booking commission marked ${nextStatus}.`);
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Failed to update commission status'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOutSingleRoom = async (rr: ReservationRoomRecord) => {
    if (!folio) return;
    const otherActive = resRooms.filter(
      (s) => s.id !== rr.id && (s.status === 'CHECKED_IN' || s.status === 'CONFIRMED'),
    );
    const isLastRoom = otherActive.length === 0;

    if (isLastRoom && absBalance > 0.05) {
      onFeedback(
        'error',
        balance > 0
          ? `Outstanding balance of ${formatMoney(balance, currency)}. Settle folio before checking out the last room.`
          : `Unrefunded credit balance of ${formatMoney(Math.abs(balance), currency)}. Issue refund first.`,
      );
      return;
    }

    const msg = isLastRoom
      ? `Check out Room #${rr.room?.roomNumber || ''} (final room in booking)? Room will be marked DIRTY for Housekeeping and the reservation will close.`
      : `Check out Room #${rr.room?.roomNumber || ''} now? The room will be marked DIRTY for Housekeeping while the remaining ${otherActive.length} room(s) stay open on this combined folio.`;
    if (!confirm(msg)) return;

    setSubmitting(true);
    try {
      const result = await pmsApi.checkOutRoom(folio.reservationId, rr.id);
      if (result?.isLastRoom) {
        onClose();
      } else {
        await onRefreshFolio(folio.reservationId);
      }
      await onReloadOverview();
      onFeedback(
        'success',
        `Room #${rr.room?.roomNumber || ''} checked out and flagged DIRTY for Housekeeping.`,
      );
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Room check-out failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async () => {
    if (!folio) return;
    if (absBalance > 0.05) {
      onFeedback(
        'error',
        balance > 0
          ? `Outstanding balance of ${formatMoney(balance, currency)}. Settle folio first.`
          : `Unrefunded credit balance of ${formatMoney(Math.abs(balance), currency)}. Issue refund first.`,
      );
      return;
    }

    if (
      !confirm(
        'Confirm guest check-out? Room will be released and marked DIRTY for Housekeeping.',
      )
    ) {
      return;
    }

    setSubmitting(true);
    try {
      await pmsApi.checkOut(folio.reservationId);
      onClose();
      await onReloadOverview();
      onFeedback(
        'success',
        `Guest checked out! Room #${folio.room?.roomNumber || ''} flagged DIRTY for Housekeeping.`,
      );
    } catch (err: unknown) {
      onFeedback('error', getErrorMessage(err, 'Check-out failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-50"
    >
      <div className="printable-statement bg-white rounded-2xl border border-[#E2E8F0] shadow-xl w-full max-w-3xl p-6 max-h-[92vh] overflow-y-auto print:shadow-none print:border-none print:p-0 print:max-h-none print:overflow-visible">
        {loading || !folio ? (
          <div className="py-16 text-center text-xs text-[#64748B]">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#00C48C]" />
            Loading guest folio statement...
          </div>
        ) : (
          <div ref={folioPrintRef} className="space-y-5">
            {/* Property Masthead */}
            <div className="flex items-start justify-between pb-4 border-b border-[#E2E8F0]">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#00C48C]">
                  {folio.property?.name || 'Hotel Property'} · Guest Folio / Tax Statement
                </div>
                {(folio.property?.address || folio.property?.phone) && (
                  <div className="text-[10.5px] text-[#64748B] mt-0.5">
                    {[folio.property?.address, folio.property?.phone, folio.property?.email]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                <h2 className="text-xl font-extrabold text-[#0F172A] mt-2">
                  {folio.guest?.fullName}
                  {folio.guest?.vipLevel && folio.guest.vipLevel !== 'STANDARD' && (
                    <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 align-middle">
                      {folio.guest.vipLevel}
                    </span>
                  )}
                </h2>
                <div className="text-xs text-[#64748B] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Folio:{' '}
                    <strong className="font-mono text-[#0F172A]">
                      {folio.folioNumber || `FOL-${folio.id?.slice(0, 8).toUpperCase()}`}
                    </strong>
                  </span>
                  <span>
                    Booking:{' '}
                    <strong className="font-mono text-[#0F172A]">
                      #{folio.reservation?.reservationNumber}
                    </strong>
                  </span>
                  <span>
                    {allRoomNums.length > 1 ? 'Rooms:' : 'Room:'}{' '}
                    <strong className="text-[#0F172A]">
                      {allRoomNums.length > 0
                        ? allRoomNums.map((n) => `#${n}`).join(', ')
                        : folio.room?.roomNumber
                        ? `#${folio.room.roomNumber}`
                        : '—'}
                    </strong>{' '}
                    {isMultiRoom ? (
                      <span className="ml-1 px-1.5 py-0.2 rounded bg-purple-100 text-purple-700 text-[10px] font-bold">
                        {resRooms.length} ROOMS · COMBINED FOLIO
                      </span>
                    ) : (
                      <>({folio.reservation?.roomType?.name || 'Standard'})</>
                    )}
                  </span>
                  <span>
                    Stay:{' '}
                    <strong className="font-mono text-[#0F172A]">
                      {formatStayWindow(folio.reservation)}
                    </strong>{' '}
                    ({formatStayDuration(folio.reservation)})
                  </span>
                </div>
                {(folio.guest?.phone ||
                  folio.guest?.homeAddress ||
                  folio.guest?.passportOrId ||
                  folio.guest?.nationality ||
                  (folio.reservation?.additionalGuestIds &&
                    folio.reservation.additionalGuestIds.length > 0)) && (
                  <div className="text-[11px] text-[#64748B] mt-1">
                    {[
                      folio.guest?.phone && `Tel: ${folio.guest.phone}`,
                      folio.guest?.homeAddress && `Address: ${folio.guest.homeAddress}`,
                      folio.guest?.passportOrId && `ID/Passport: ${folio.guest.passportOrId}`,
                      ...(folio.reservation?.additionalGuestIds || []).map(
                        (extra, idx) =>
                          `Guest ${idx + 2} ID: ${extra.idNumber}${
                            extra.guestName ? ` (${extra.guestName})` : ''
                          }`,
                      ),
                      folio.guest?.nationality && `Nationality: ${folio.guest.nationality}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>

              <div className="text-right shrink-0">
                <div className="flex items-center justify-end gap-2">
                  <span
                    className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                      folio.status === 'SETTLED'
                        ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    {folio.status}
                  </span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="text-[#94A3B8] hover:text-[#0F172A] print:hidden p-1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="text-[10px] text-[#64748B] mt-2 font-mono">
                  Status: {folio.reservation?.status}
                </div>
              </div>
            </div>

            {/* Multi-Room Group Control Panel */}
            {isMultiRoom && (
              <div className="p-3 rounded-xl bg-purple-50/60 border border-purple-200 space-y-2 print:hidden">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-purple-900">
                    <BedDouble className="w-3.5 h-3.5 text-purple-600" />
                    <span>
                      Rooms in This Family / Group Booking ({activeCheckedInRoomsCount}/{resRooms.length} Checked In)
                    </span>
                  </div>
                  <span className="text-[10.5px] text-purple-700 font-medium">
                    Shared Master Folio
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {resRooms.map((rr, idx) => {
                    const rrCheckedIn = rr.status === 'CHECKED_IN';
                    const rrConfirmed = rr.status === 'CONFIRMED';
                    return (
                      <div
                        key={rr.id}
                        className="p-2.5 rounded-xl bg-white border border-purple-200/80 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                            <span className="font-mono">
                              {rr.room?.roomNumber ? `#${rr.room.roomNumber}` : `Room ${idx + 1} (Unassigned)`}
                            </span>
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded-md ${
                                rrCheckedIn
                                  ? 'bg-[#ECFDF5] text-[#065F46]'
                                  : rrConfirmed
                                  ? 'bg-blue-50 text-blue-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {rr.status}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#64748B] truncate">
                            {rr.roomType?.name || 'Standard'} · {formatMoney(rr.totalAmount, currency)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {rrConfirmed && onOpenCheckIn && folio.reservation && (
                            <button
                              type="button"
                              onClick={() => onOpenCheckIn(folio.reservation!)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#00C48C] hover:bg-[#00B07D] text-white text-[10px] font-bold"
                            >
                              <Key className="w-3 h-3" />
                              <span>Check-In</span>
                            </button>
                          )}
                          {rrCheckedIn && folio.reservation && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenMoveRoom(folio.reservation!, rr.id)}
                                title="Move this room"
                                className="p-1.5 rounded-lg border border-[#E2E8F0] hover:bg-[#F8FAFC] text-[#475569] hover:text-blue-600"
                              >
                                <ArrowLeftRight className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleCheckOutSingleRoom(rr)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold disabled:opacity-50"
                              >
                                <LogOut className="w-3 h-3" />
                                <span>Check-Out</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Internal Booking Commission Strip (Never printed on Guest Tax Statement) */}
            {isCommissionEnabled && folio.reservation?.hasCommission && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-700 shrink-0" />
                  <div>
                    <span className="font-bold text-[#0F172A]">
                      Commission (Internal):{' '}
                      <span className="font-mono">
                        {formatMoney(folio.reservation.commissionAmount || 0, currency)}
                      </span>
                    </span>
                    <span
                      className={`ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        folio.reservation.commissionStatus === 'PAID'
                          ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                          : 'bg-white text-amber-700 border-amber-300'
                      }`}
                    >
                      {folio.reservation.commissionStatus || 'PENDING'}
                    </span>
                    {folio.reservation.commissionNotes && (
                      <span className="ml-2 text-[11px] text-[#64748B]">
                        · {folio.reservation.commissionNotes}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleMarkCommissionPaid()}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition disabled:opacity-50 ${
                    folio.reservation.commissionStatus === 'PAID'
                      ? 'bg-white border border-amber-300 text-amber-800 hover:bg-amber-100'
                      : 'bg-[#00C48C] hover:bg-[#00B07D] text-white'
                  }`}
                >
                  {folio.reservation.commissionStatus === 'PAID' ? 'Set Pending' : 'Mark Paid'}
                </button>
              </div>
            )}

            {/* Stay Actions Bar */}
            {isCheckedIn && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] print:hidden">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void openPostChargeModal('POS_MENU')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] hover:border-[#00C48C] text-[11px] font-bold text-[#0F172A]"
                  >
                    <UtensilsCrossed className="w-3.5 h-3.5 text-[#00C48C]" />
                    <span>Order Meal / Post Charge</span>
                  </button>
                  <button
                    type="button"
                    onClick={openPaymentModal}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#00C48C] hover:bg-[#00B07D] text-[11px] font-bold text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Settle Payment</span>
                  </button>
                  {canAdjustFolio && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDiscountOpen(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] hover:border-amber-400 text-[11px] font-bold text-[#334155]"
                      >
                        <Percent className="w-3.5 h-3.5 text-amber-600" />
                        <span>Discount</span>
                      </button>
                      {Number(folio.totalPayments) > 0 && (
                        <button
                          type="button"
                          onClick={openRefundModal}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] hover:border-rose-400 text-[11px] font-bold text-[#334155]"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                          <span>Refund</span>
                        </button>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => folio.reservation && onOpenMoveRoom(folio.reservation)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[11px] font-semibold text-[#334155]"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 text-blue-600" />
                    <span>Move Room</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => folio.reservation && onOpenAdjustDates(folio.reservation)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[11px] font-semibold text-[#334155]"
                  >
                    <CalendarClock className="w-3.5 h-3.5 text-purple-600" />
                    <span>Stay Dates</span>
                  </button>
                </div>
              </div>
            )}

            {/* Financial Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-[#F8FAFC] rounded-2xl border border-[#E2E8F0]">
              <div>
                <div className="text-[10px] font-bold text-[#64748B] uppercase">Total Charges</div>
                <div className="text-base font-extrabold font-mono text-[#0F172A]">
                  {formatMoney(folio.totalCharges, currency)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-[#64748B] uppercase">
                  Payments Received
                </div>
                <div className="text-base font-extrabold font-mono text-[#00C48C]">
                  {formatMoney(folio.totalPayments, currency)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-[#64748B] uppercase">
                  {balance < -0.05 ? 'Guest Credit (Refund Due)' : 'Outstanding Balance'}
                </div>
                <div
                  className={`text-base font-extrabold font-mono ${
                    balance > 0.05
                      ? 'text-rose-600'
                      : balance < -0.05
                      ? 'text-amber-600'
                      : 'text-[#00C48C]'
                  }`}
                >
                  {formatMoney(balance, currency)}
                </div>
              </div>
            </div>

            {/* Category Subtotals Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="px-3 py-2 rounded-xl bg-white border border-[#E2E8F0]">
                <div className="text-[#64748B] font-semibold">Lodging, Tax & Svc</div>
                <div className="font-mono font-bold text-[#0F172A] mt-0.5">
                  {formatMoney(lodgingTaxTotal, currency)}
                </div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-white border border-[#E2E8F0]">
                <div className="text-[#64748B] font-semibold">Dining & Room Service</div>
                <div className="font-mono font-bold text-[#0F172A] mt-0.5">
                  {formatMoney(posTotal, currency)}
                </div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-white border border-[#E2E8F0]">
                <div className="text-[#64748B] font-semibold">In-Room Extras</div>
                <div className="font-mono font-bold text-[#0F172A] mt-0.5">
                  {formatMoney(extrasTotal, currency)}
                </div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-white border border-[#E2E8F0]">
                <div className="text-[#64748B] font-semibold">Discounts & Credits</div>
                <div className="font-mono font-bold text-rose-600 mt-0.5">
                  {formatMoney(adjustmentsTotal, currency)}
                </div>
              </div>
            </div>

            {/* Itemized Charges Table */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Itemized Charges & Adjustments ({items.length})
                </h4>
              </div>
              <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFC] text-[10px] text-[#64748B] uppercase font-bold border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-3 py-2 text-left">Posted</th>
                      <th className="px-3 py-2 text-left">Category</th>
                      <th className="px-3 py-2 text-left">Description</th>
                      <th className="px-3 py-2 text-left">Ref #</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      {isCheckedIn && canAdjustFolio && (
                        <th className="px-3 py-2 text-right print:hidden">Action</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] font-medium text-[#334155]">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3.5 py-4 text-center text-[#94A3B8]">
                          No folio items posted yet.
                        </td>
                      </tr>
                    ) : (
                      items.map((item) => {
                        const isVoided = voidedSet.has(item.id);
                        const isReversal =
                          typeof item.referenceId === 'string' &&
                          item.referenceId.startsWith('VOID:');
                        const isNegative = Number(item.amount) < 0;

                        return (
                          <tr
                            key={item.id}
                            className={isVoided ? 'bg-slate-50/80 text-[#94A3B8]' : ''}
                          >
                            <td className="px-3 py-2 text-[10.5px] font-mono text-[#64748B] whitespace-nowrap">
                              {formatDateTime(item.postedAt)}
                            </td>
                            <td className="px-3 py-2 font-mono text-[10.5px] font-bold">
                              <span
                                className={`px-1.5 py-0.5 rounded ${
                                  isReversal || isNegative
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-[#F1F5F9] text-[#0F172A]'
                                }`}
                              >
                                {isReversal ? 'VOID_REV' : item.chargeType}
                              </span>
                            </td>
                            <td className={`px-3 py-2 ${isVoided ? 'line-through' : ''}`}>
                              {item.description}
                              {isVoided && (
                                <span className="ml-2 no-underline inline-block text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                                  VOIDED
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-[10.5px] text-[#64748B]">
                              {item.referenceId || '—'}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono font-bold whitespace-nowrap ${
                                isNegative
                                  ? 'text-rose-600'
                                  : isVoided
                                  ? 'text-[#94A3B8] line-through'
                                  : 'text-[#0F172A]'
                              }`}
                            >
                              {formatMoney(item.amount, currency)}
                            </td>
                            {isCheckedIn && canAdjustFolio && (
                              <td className="px-3 py-2 text-right print:hidden">
                                {!isVoided && !isReversal && Number(item.amount) !== 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVoidTargetItem(item);
                                      setVoidReason('');
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[10px] font-bold text-rose-700"
                                    title="Void charge with audit reversal"
                                  >
                                    <Ban className="w-3 h-3" />
                                    <span>Void</span>
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Payments & Refunds Table */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Payments, Deposits & Refunds ({payments.length})
                </h4>
              </div>
              <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFC] text-[10px] text-[#64748B] uppercase font-bold border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-3 py-2 text-left">Paid At</th>
                      <th className="px-3 py-2 text-left">Method</th>
                      <th className="px-3 py-2 text-left">Receipt / Ref #</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] font-medium text-[#334155]">
                    {payments.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3.5 py-4 text-center text-[#94A3B8]">
                          No payments recorded yet.
                        </td>
                      </tr>
                    ) : (
                      payments.map((pmt) => {
                        const isRefund =
                          Number(pmt.amount) < 0 ||
                          String(pmt.paymentMethod).startsWith('REFUND_');
                        return (
                          <tr key={pmt.id}>
                            <td className="px-3 py-2 text-[10.5px] font-mono text-[#64748B]">
                              {formatDateTime(pmt.paidAt)}
                            </td>
                            <td
                              className={`px-3 py-2 font-bold ${
                                isRefund ? 'text-rose-600' : 'text-[#00C48C]'
                              }`}
                            >
                              {pmt.paymentMethod}
                            </td>
                            <td className="px-3 py-2 font-mono text-[10.5px] text-[#64748B]">
                              {pmt.receiptNumber || '—'}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono font-bold ${
                                isRefund ? 'text-rose-600' : 'text-[#00C48C]'
                              }`}
                            >
                              {formatMoney(pmt.amount, currency)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Collapsible Audit Trail */}
            <div className="border border-[#E2E8F0] rounded-xl overflow-hidden print:hidden">
              <button
                type="button"
                onClick={() => setAuditOpen((prev) => !prev)}
                className="w-full px-3.5 py-2.5 bg-[#F8FAFC] flex items-center justify-between text-xs font-bold text-[#334155] hover:bg-[#F1F5F9]"
              >
                <span className="flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Folio Activity & Audit Trail ({folio.auditTrail?.length || 0})</span>
                </span>
                {auditOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {auditOpen && (
                <div className="divide-y divide-[#F1F5F9] max-h-48 overflow-y-auto text-[11px]">
                  {(folio.auditTrail || []).length === 0 ? (
                    <div className="p-3 text-center text-[#94A3B8]">No audit entries logged yet.</div>
                  ) : (
                    (folio.auditTrail || []).map((log) => (
                      <div key={log.id} className="px-3.5 py-2 flex items-start justify-between gap-3">
                        <div>
                          <span className="font-mono font-bold text-[#0F172A]">{log.action}</span>
                          <span className="text-[#64748B] ml-2">by {log.actorName}</span>
                          {log.details && (
                            <div className="text-[10.5px] text-[#64748B] font-mono mt-0.5 break-all">
                              {log.details}
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-[#94A3B8] shrink-0">
                          {formatDateTime(log.createdAt)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Print Signature Footer */}
            <div className="hidden print:grid grid-cols-2 gap-10 pt-8 mt-6 border-t border-[#E2E8F0] text-xs text-[#475569]">
              <div>
                <div className="border-b border-dashed border-[#94A3B8] pb-6 mb-1" />
                <div>Guest Signature</div>
              </div>
              <div>
                <div className="border-b border-dashed border-[#94A3B8] pb-6 mb-1" />
                <div>Front Desk Cashier / Authorized Signatory</div>
              </div>
            </div>

            {/* Actions Bottom Bar */}
            <div className="pt-4 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void printA4Document(folioPrintRef.current, {
                      title: `Guest Folio — ${folio.folioNumber || folio.reservation?.reservationNumber || ''}`,
                      propertyName: folio.property?.name,
                      showHeader: false,
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-2 border border-[#CBD5E1] text-[#334155] text-xs font-bold rounded-xl hover:bg-[#F8FAFC]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Tax Statement</span>
                </button>
                {isCheckedIn && absBalance > 0.05 && (
                  <span className="text-[11px] font-semibold text-amber-700 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {balance > 0 ? 'Settle balance to check out' : 'Refund credit balance to check out'}
                  </span>
                )}
                {isCheckedIn && absBalance <= 0.05 && (
                  <span className="text-[11px] font-semibold text-[#00C48C] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Folio balanced — ready for check-out
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                >
                  Close
                </button>
                {isCheckedIn && (
                  <button
                    type="button"
                    onClick={handleCheckOut}
                    disabled={!canCheckOut || submitting}
                    className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition shadow-xs disabled:opacity-40"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>
                      {isMultiRoom ? 'Complete Check-Out (All Rooms)' : 'Complete Check-Out'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sub-Modal: Order POS Menu Items / Post In-Room Charge */}
      {postChargeOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPostChargeOpen(false);
          }}
          className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-60 print:hidden"
        >
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#F1F5F9] mb-3.5">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Add Meal / Charge to Guest Folio
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  Pick live POS menu items (with optional Kitchen KOT) or post a manual charge.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPostChargeOpen(false)}
                className="text-[#94A3B8] hover:text-[#0F172A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 2-Tab Switcher: POS Menu Items vs Manual Charge */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F1F5F9] mb-4 text-xs font-bold">
              <button
                type="button"
                onClick={() => setChargeMode('POS_MENU')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition ${
                  chargeMode === 'POS_MENU'
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <UtensilsCrossed className="w-3.5 h-3.5 text-[#00C48C]" />
                <span>Menu / POS Items</span>
              </button>
              <button
                type="button"
                onClick={() => setChargeMode('CUSTOM')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition ${
                  chargeMode === 'CUSTOM'
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <ReceiptText className="w-3.5 h-3.5 text-blue-600" />
                <span>Custom / Manual Charge</span>
              </button>
            </div>

            {chargeMode === 'POS_MENU' ? (
              <form onSubmit={handlePostPosCharge} className="space-y-3.5">
                {/* Multi-room selector if booking has multiple checked-in rooms */}
                {isMultiRoom && (
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] mb-1">
                      Deliver / Tag to Room
                    </label>
                    <select
                      value={posRoomId}
                      onChange={(e) => setPosRoomId(e.target.value)}
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-bold"
                    >
                      {resRooms
                        .filter((rr) => rr.status === 'CHECKED_IN' && rr.roomId)
                        .map((rr) => (
                          <option key={rr.id} value={rr.roomId || ''}>
                            Room #{rr.room?.roomNumber || '—'} ({rr.roomType?.name || 'Standard'})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {/* Search & Category Filter */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={posSearch}
                      onChange={(e) => setPosSearch(e.target.value)}
                      placeholder="Search menu items (e.g. Fried Rice, Devilled Chicken, Juice)..."
                      className="w-full pl-8 pr-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs focus:bg-white focus:outline-none focus:border-[#00C48C]"
                    />
                  </div>
                  {posCategories.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      <button
                        type="button"
                        onClick={() => setPosCategoryId('')}
                        className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap ${
                          posCategoryId === ''
                            ? 'bg-[#0F172A] text-white'
                            : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        All ({posProducts.length})
                      </button>
                      {posCategories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setPosCategoryId(cat.id)}
                          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap ${
                            posCategoryId === cat.id
                              ? 'bg-[#00C48C] text-white'
                              : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A]'
                          }`}
                        >
                          {cat.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Catalog Picker */}
                <div className="border border-[#E2E8F0] rounded-xl divide-y divide-[#F1F5F9] max-h-52 overflow-y-auto">
                  {loadingPosMenu ? (
                    <div className="py-8 text-center text-xs text-[#64748B]">
                      <RefreshCw className="w-4 h-4 animate-spin mx-auto mb-1.5 text-[#00C48C]" />
                      Loading POS menu catalog...
                    </div>
                  ) : filteredPosProducts.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#94A3B8]">
                      No matching POS menu items found.
                    </div>
                  ) : (
                    filteredPosProducts.map((prod) => {
                      const inCart = posCart.find((i) => i.productId === prod.id);
                      return (
                        <div
                          key={prod.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-[#F8FAFC]"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#0F172A] truncate">
                              {prod.name}
                            </div>
                            <div className="text-[10.5px] font-mono text-[#00C48C] font-bold">
                              {formatMoney(prod.price, currency)}
                            </div>
                          </div>
                          {inCart ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => updatePosCartQty(prod.id, -1)}
                                className="w-6 h-6 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] flex items-center justify-center text-[#334155]"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-6 text-center text-xs font-mono font-bold text-[#0F172A]">
                                {inCart.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updatePosCartQty(prod.id, 1)}
                                className="w-6 h-6 rounded-lg bg-[#00C48C] hover:bg-[#00B07D] text-white flex items-center justify-center"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => addPosCartItem(prod)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] text-[#065F46] text-[11px] font-bold shrink-0"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add</span>
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Selected Items Summary */}
                {posCart.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] space-y-1.5 text-xs">
                    <div className="font-bold text-[#065F46] flex items-center justify-between">
                      <span>Selected Items ({posCart.reduce((s, i) => s + i.quantity, 0)})</span>
                      <button
                        type="button"
                        onClick={() => setPosCart([])}
                        className="text-[10.5px] font-semibold text-rose-600 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="space-y-0.5 text-[11px] text-[#065F46]/90">
                      {posCart.map((item) => (
                        <div key={item.productId} className="flex justify-between">
                          <span>
                            {item.quantity}× {item.name}
                          </span>
                          <span className="font-mono font-bold">
                            {formatMoney(item.price * item.quantity, currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="pt-1.5 border-t border-[#A7F3D0] space-y-0.5 text-[11px]">
                      {(posCartTax > 0 || posCartSvc > 0) && (
                        <div className="flex justify-between text-[#065F46]/80">
                          <span>
                            Subtotal +{' '}
                            {[
                              posTaxRate > 0 && `Tax ${posTaxRate}%`,
                              posSvcRate > 0 && `Svc ${posSvcRate}%`,
                            ]
                              .filter(Boolean)
                              .join(' & ')}
                          </span>
                          <span className="font-mono">
                            {formatMoney(posCartSubtotal, currency)} +{' '}
                            {formatMoney(posCartTax + posCartSvc, currency)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between font-extrabold text-xs text-[#065F46]">
                        <span>Total to Post to Folio</span>
                        <span className="font-mono">{formatMoney(posCartGrandTotal, currency)}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Kitchen Notes & KDS Toggle */}
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] mb-1">
                    Kitchen / Delivery Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={posNotes}
                    onChange={(e) => setPosNotes(e.target.value)}
                    placeholder="e.g. Less spicy, deliver at 8:00 PM"
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                  />
                </div>

                <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={posSendToKitchen}
                    onChange={(e) => setPosSendToKitchen(e.target.checked)}
                    className="w-4 h-4 accent-[#00C48C] rounded"
                  />
                  <ChefHat className="w-4 h-4 text-[#00C48C] shrink-0" />
                  <div>
                    <div className="font-bold text-[#0F172A]">Send KOT to Kitchen Display (KDS)</div>
                    <div className="text-[10.5px] text-[#64748B]">
                      Uncheck if items were already served or handed over from counter/minibar.
                    </div>
                  </div>
                </label>

                <div className="pt-2 flex justify-end gap-2 border-t border-[#F1F5F9]">
                  <button
                    type="button"
                    onClick={() => setPostChargeOpen(false)}
                    className="px-3.5 py-2 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || posCart.length === 0}
                    className="px-4 py-2 bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50"
                  >
                    {submitting
                      ? 'Posting...'
                      : `Post to Folio (${formatMoney(posCartGrandTotal, currency)})`}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handlePostCharge} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">
                    Charge Category
                  </label>
                  <select
                    value={newCharge.chargeType}
                    onChange={(e) => setNewCharge({ ...newCharge, chargeType: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-bold"
                  >
                    <option value="MINIBAR">Minibar Consumables</option>
                    <option value="ROOM_SERVICE">Room Service Dining</option>
                    <option value="LAUNDRY">Express Laundry</option>
                    <option value="RESTAURANT_POS">Restaurant POS Transfer</option>
                    <option value="OTHER">Other / Spa / Airport Transfer / Damages</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">
                    Item Description
                  </label>
                  <input
                    type="text"
                    required
                    value={newCharge.description}
                    onChange={(e) => setNewCharge({ ...newCharge, description: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-medium"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">Quantity</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={newCharge.quantity}
                      onChange={(e) =>
                        setNewCharge({ ...newCharge, quantity: Math.max(1, Number(e.target.value)) })
                      }
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1">
                      Unit Amount ({currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={newCharge.amount}
                      onChange={(e) => setNewCharge({ ...newCharge, amount: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold"
                    />
                  </div>
                </div>
                <div className="text-[11px] text-[#64748B] font-mono text-right">
                  Line Total: <strong>{formatMoney(newCharge.amount * newCharge.quantity, currency)}</strong>
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPostChargeOpen(false)}
                    className="px-3 py-1.5 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-3 py-1.5 bg-[#00C48C] text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50"
                  >
                    {submitting ? 'Posting...' : 'Post Charge'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Sub-Modal: Settle Payment */}
      {postPaymentOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPostPaymentOpen(false);
          }}
          className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-60 print:hidden"
        >
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl w-full max-w-sm p-5">
            <h3 className="text-sm font-bold text-[#0F172A] mb-3">Settle Folio Payment</h3>
            <form onSubmit={handlePostPayment} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Payment Method
                </label>
                <select
                  value={newPayment.paymentMethod}
                  onChange={(e) =>
                    setNewPayment({ ...newPayment, paymentMethod: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-bold"
                >
                  <option value="CARD">Credit / Debit Card</option>
                  <option value="CASH">Cash Currency</option>
                  <option value="BANK_TRANSFER">Direct Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Amount Paid ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={newPayment.amount}
                  onChange={(e) =>
                    setNewPayment({ ...newPayment, amount: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold text-[#00C48C]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Auth / Reference # (Optional)
                </label>
                <input
                  type="text"
                  value={newPayment.referenceNumber}
                  onChange={(e) =>
                    setNewPayment({ ...newPayment, referenceNumber: e.target.value })
                  }
                  placeholder="e.g. AUTH-4821 or TXN ref"
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPostPaymentOpen(false)}
                  className="px-3 py-1.5 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 bg-[#00C48C] text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal: Apply Discount / Allowance */}
      {discountOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setDiscountOpen(false);
          }}
          className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-60 print:hidden"
        >
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl w-full max-w-sm p-5">
            <h3 className="text-sm font-bold text-[#0F172A] mb-3">Apply Discount / Allowance</h3>
            <form onSubmit={handleApplyDiscount} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Discount Amount ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={discountForm.amount}
                  onChange={(e) =>
                    setDiscountForm({ ...discountForm, amount: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Authorization Reason *
                </label>
                <input
                  type="text"
                  required
                  value={discountForm.reason}
                  onChange={(e) => setDiscountForm({ ...discountForm, reason: e.target.value })}
                  placeholder="e.g. Corporate rate match / service recovery"
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDiscountOpen(false)}
                  className="px-3 py-1.5 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50"
                >
                  Apply Allowance
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal: Issue Refund */}
      {refundOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setRefundOpen(false);
          }}
          className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-60 print:hidden"
        >
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl w-full max-w-sm p-5">
            <h3 className="text-sm font-bold text-[#0F172A] mb-3">Issue Guest Refund</h3>
            <form onSubmit={handlePostRefund} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Refund Method</label>
                <select
                  value={refundForm.paymentMethod}
                  onChange={(e) =>
                    setRefundForm({ ...refundForm, paymentMethod: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-bold"
                >
                  <option value="CASH">Cash Refund</option>
                  <option value="CARD">Card Reversal</option>
                  <option value="BANK_TRANSFER">Bank Transfer Refund</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Refund Amount ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={refundForm.amount}
                  onChange={(e) =>
                    setRefundForm({ ...refundForm, amount: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold text-rose-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Reason *
                </label>
                <input
                  type="text"
                  required
                  value={refundForm.reason}
                  onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
                  placeholder="e.g. Early departure / deposit overpayment"
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundOpen(false)}
                  className="px-3 py-1.5 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50"
                >
                  Confirm Refund
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal: Void Item Reason */}
      {voidTargetItem && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setVoidTargetItem(null);
          }}
          className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-60 print:hidden"
        >
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl w-full max-w-sm p-5">
            <h3 className="text-sm font-bold text-[#0F172A] mb-1">Void Folio Charge</h3>
            <p className="text-xs text-[#64748B] mb-3">
              Posts an audited reversing entry for{' '}
              <strong className="text-[#0F172A]">{voidTargetItem.description}</strong> (
              {formatMoney(voidTargetItem.amount, currency)}).
            </p>
            <form onSubmit={handleConfirmVoid} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">
                  Void Reason *
                </label>
                <input
                  type="text"
                  required
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="e.g. Posted to wrong room / guest disputed"
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVoidTargetItem(null)}
                  className="px-3 py-1.5 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50"
                >
                  Confirm Void
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
