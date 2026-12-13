'use client';

import React, { useState } from 'react';
import { pmsApi } from '@/lib/api';
import { getTenantModules } from '@/lib/permissions';
import { UserPlus, X, Key } from 'lucide-react';
import { FrontDeskRoom, formatMoney, getErrorMessage } from './frontDeskUtils';
import AdditionalGuestIdsSection, {
  AdditionalGuestIdEntry,
} from './AdditionalGuestIdsSection';

interface WalkInCheckInModalProps {
  open: boolean;
  rooms: FrontDeskRoom[];
  currency?: string;
  todayDate?: string;
  onClose: () => void;
  onSuccess: (reservationId: string) => Promise<void>;
}

export default function WalkInCheckInModal({
  open,
  rooms,
  currency,
  todayDate,
  onClose,
  onSuccess,
}: WalkInCheckInModalProps) {
  const defaultIn = todayDate || new Date().toISOString().split('T')[0];
  const defaultOut = new Date(new Date(defaultIn).getTime() + 86400000)
    .toISOString()
    .split('T')[0];

  const isSimplifiedGuestMode = getTenantModules().includes(
    'pms_simplified_guest_ids',
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [additionalGuestIds, setAdditionalGuestIds] = useState<
    AdditionalGuestIdEntry[]
  >([]);
  const [form, setForm] = useState({
    guestName: '',
    guestPhone: '',
    guestEmail: '',
    passportOrId: '',
    nationality: 'Sri Lankan',
    roomId: '',
    checkInDate: defaultIn,
    checkOutDate: defaultOut,
    adultsCount: 2,
    childrenCount: 0,
    depositPaid: 0,
    specialRequests: '',
  });

  if (!open) return null;

  const handleTotalGuestsChange = (rawVal: number) => {
    const nextTotal = Math.max(1, Math.floor(Number(rawVal) || 1));
    setForm((prev) => ({ ...prev, adultsCount: nextTotal, childrenCount: 0 }));
    const maxAdditional = Math.max(0, nextTotal - 1);
    setAdditionalGuestIds((prev) =>
      prev.length > maxAdditional ? prev.slice(0, maxAdditional) : prev,
    );
  };

  const readyRooms = rooms.filter(
    (r) =>
      r.status === 'AVAILABLE' &&
      (r.cleanlinessStatus === 'CLEAN' || r.cleanlinessStatus === 'INSPECTED'),
  );
  const selectedRoom = readyRooms.find((r) => r.id === form.roomId);
  const nights =
    form.checkInDate && form.checkOutDate
      ? Math.max(
          1,
          Math.ceil(
            (new Date(form.checkOutDate).getTime() - new Date(form.checkInDate).getTime()) /
              86400000,
          ),
        )
      : 1;
  const estSubtotal = selectedRoom
    ? nights * Number(selectedRoom.roomType?.basePricePerNight || 0)
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.roomId) {
      setError('Please select a clean available room.');
      return;
    }

    if (isSimplifiedGuestMode) {
      if (!form.passportOrId.trim()) {
        setError('Primary guest NIC or Passport number is required.');
        return;
      }
      const totalGuests = Math.max(1, Math.floor(Number(form.adultsCount) || 1));
      const cleanedExtras = additionalGuestIds
        .map((item) => ({
          idNumber: item.idNumber.trim(),
          guestName: item.guestName?.trim() || undefined,
        }))
        .filter((item) => item.idNumber.length > 0);
      if (1 + cleanedExtras.length > totalGuests) {
        setError(
          `You can add at most ${totalGuests} NIC / Passport entries for ${totalGuests} guests.`,
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const totalGuests = Math.max(1, Math.floor(Number(form.adultsCount) || 1));
      const cleanedExtras = additionalGuestIds
        .map((item) => ({
          idNumber: item.idNumber.trim(),
          guestName: item.guestName?.trim() || undefined,
        }))
        .filter((item) => item.idNumber.length > 0);

      const res = await pmsApi.walkInCheckIn({
        ...form,
        nationality: isSimplifiedGuestMode ? undefined : form.nationality,
        adultsCount: totalGuests,
        childrenCount: isSimplifiedGuestMode ? 0 : Number(form.childrenCount) || 0,
        totalGuests: isSimplifiedGuestMode ? totalGuests : undefined,
        additionalGuestIds: isSimplifiedGuestMode ? cleanedExtras : undefined,
        depositPaid: Number(form.depositPaid) || 0,
      });
      await onSuccess(res.reservation.id);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Walk-in check-in failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-[#F1F5F9] mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#00C48C] flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">Walk-In Direct Check-In</h3>
              <p className="text-[11px] text-[#64748B]">
                Register guest, assign room, and open folio in one step.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#94A3B8] hover:text-[#0F172A]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">
              Guest Full Name *
            </label>
            <input
              type="text"
              required
              value={form.guestName}
              onChange={(e) => setForm({ ...form, guestName: e.target.value })}
              placeholder="e.g. Nimal Perera"
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-semibold focus:bg-white focus:outline-none focus:border-[#00C48C]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#334155] mb-1">Phone</label>
              <input
                type="text"
                value={form.guestPhone}
                onChange={(e) => setForm({ ...form, guestPhone: e.target.value })}
                placeholder="+94 77 123 4567"
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#334155] mb-1">Email</label>
              <input
                type="email"
                value={form.guestEmail}
                onChange={(e) => setForm({ ...form, guestEmail: e.target.value })}
                placeholder="guest@example.com"
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
              />
            </div>
          </div>

          {isSimplifiedGuestMode ? (
            <AdditionalGuestIdsSection
              primaryId={form.passportOrId}
              onPrimaryIdChange={(val) => setForm({ ...form, passportOrId: val })}
              totalGuests={form.adultsCount}
              additionalIds={additionalGuestIds}
              onAdditionalIdsChange={setAdditionalGuestIds}
            />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Passport / NIC #</label>
                <input
                  type="text"
                  value={form.passportOrId}
                  onChange={(e) => setForm({ ...form, passportOrId: e.target.value })}
                  placeholder="ID or Passport #"
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Nationality</label>
                <input
                  type="text"
                  value={form.nationality}
                  onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">
              Assign Clean Available Room *
            </label>
            <select
              required
              value={form.roomId}
              onChange={(e) => setForm({ ...form, roomId: e.target.value })}
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-bold focus:outline-none focus:border-[#00C48C]"
            >
              <option value="">
                {readyRooms.length === 0
                  ? '-- No Clean Available Rooms --'
                  : '-- Select Room --'}
              </option>
              {readyRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  #{r.roomNumber} · {r.roomType?.name} · Floor {r.floor} ({formatMoney(r.roomType?.basePricePerNight, currency)}/nt) [{r.cleanlinessStatus}]
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#334155] mb-1">Check-In Date</label>
              <input
                type="date"
                required
                value={form.checkInDate}
                onChange={(e) => setForm({ ...form, checkInDate: e.target.value })}
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#334155] mb-1">Check-Out Date</label>
              <input
                type="date"
                required
                value={form.checkOutDate}
                onChange={(e) => setForm({ ...form, checkOutDate: e.target.value })}
                className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-semibold"
              />
            </div>
          </div>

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
                  value={form.adultsCount}
                  onChange={(e) => handleTotalGuestsChange(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Advance Deposit</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.depositPaid}
                  onChange={(e) => setForm({ ...form, depositPaid: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold text-[#00C48C]"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Adults</label>
                <input
                  type="number"
                  min="1"
                  value={form.adultsCount}
                  onChange={(e) => setForm({ ...form, adultsCount: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Children</label>
                <input
                  type="number"
                  min="0"
                  value={form.childrenCount}
                  onChange={(e) => setForm({ ...form, childrenCount: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Advance Deposit</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.depositPaid}
                  onChange={(e) => setForm({ ...form, depositPaid: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold text-[#00C48C]"
                />
              </div>
            </div>
          )}

          {selectedRoom && (
            <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-between text-xs">
              <span className="font-semibold text-[#065F46]">
                Estimated Lodging ({nights} {nights === 1 ? 'Night' : 'Nights'} before tax/svc)
              </span>
              <span className="font-mono font-extrabold text-[#065F46]">
                {formatMoney(estSubtotal, currency)}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">Special Requests / Notes</label>
            <textarea
              rows={2}
              value={form.specialRequests}
              onChange={(e) => setForm({ ...form, specialRequests: e.target.value })}
              placeholder="Early arrival, extra bed, allergies..."
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs"
            />
          </div>

          <div className="pt-3 flex justify-end gap-2 border-t border-[#F1F5F9]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#E2E8F0] text-xs font-semibold rounded-xl text-[#64748B]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || readyRooms.length === 0}
              className="flex items-center gap-1.5 px-4 py-2 bg-[#00C48C] hover:bg-[#00B07D] text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50"
            >
              <Key className="w-3.5 h-3.5" />
              <span>{submitting ? 'Checking In...' : 'Check-In & Open Folio'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
