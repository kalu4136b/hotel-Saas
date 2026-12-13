'use client';

import React from 'react';
import { Plus, Trash2, IdCard } from 'lucide-react';

export interface AdditionalGuestIdEntry {
  idNumber: string;
  guestName?: string;
}

interface AdditionalGuestIdsSectionProps {
  primaryId: string;
  onPrimaryIdChange: (value: string) => void;
  totalGuests: number;
  additionalIds: AdditionalGuestIdEntry[];
  onAdditionalIdsChange: (next: AdditionalGuestIdEntry[]) => void;
}

export default function AdditionalGuestIdsSection({
  primaryId,
  onPrimaryIdChange,
  totalGuests,
  additionalIds,
  onAdditionalIdsChange,
}: AdditionalGuestIdsSectionProps) {
  const safeTotal = Math.max(1, Math.floor(Number(totalGuests) || 1));
  const maxAdditional = Math.max(0, safeTotal - 1);
  const canAddMore = additionalIds.length < maxAdditional;
  const filledCount =
    (primaryId.trim() ? 1 : 0) +
    additionalIds.filter((item) => item.idNumber.trim().length > 0).length;

  const handleAdd = () => {
    if (!canAddMore) return;
    onAdditionalIdsChange([...additionalIds, { idNumber: '', guestName: '' }]);
  };

  const handleUpdate = (
    index: number,
    field: keyof AdditionalGuestIdEntry,
    value: string,
  ) => {
    const next = additionalIds.map((entry, idx) =>
      idx === index ? { ...entry, [field]: value } : entry,
    );
    onAdditionalIdsChange(next);
  };

  const handleRemove = (index: number) => {
    onAdditionalIdsChange(additionalIds.filter((_, idx) => idx !== index));
  };

  return (
    <div className="space-y-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-1.5 text-xs font-bold text-[#334155]">
          <IdCard className="w-3.5 h-3.5 text-[#00C48C]" />
          <span>Primary Guest NIC / Passport # *</span>
        </label>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-[#E2E8F0] text-[#64748B]">
          {filledCount} / {safeTotal} {safeTotal === 1 ? 'ID' : 'IDs'}
        </span>
      </div>

      <input
        type="text"
        required
        value={primaryId}
        onChange={(e) => onPrimaryIdChange(e.target.value)}
        placeholder="Compulsory NIC or Passport # (Guest 1)"
        className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono focus:outline-none focus:border-[#00C48C]"
      />

      {additionalIds.length > 0 && (
        <div className="space-y-2 pt-1">
          {additionalIds.map((entry, idx) => (
            <div
              key={idx}
              className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center"
            >
              <input
                type="text"
                value={entry.idNumber}
                onChange={(e) => handleUpdate(idx, 'idNumber', e.target.value)}
                placeholder={`Guest ${idx + 2} NIC / Passport #`}
                className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono focus:outline-none focus:border-[#00C48C]"
              />
              <input
                type="text"
                value={entry.guestName || ''}
                onChange={(e) => handleUpdate(idx, 'guestName', e.target.value)}
                placeholder={`Guest ${idx + 2} Name (optional)`}
                className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs focus:outline-none focus:border-[#00C48C]"
              />
              <button
                type="button"
                onClick={() => handleRemove(idx)}
                title="Remove guest ID"
                className="p-2 rounded-xl border border-[#E2E8F0] bg-white text-[#94A3B8] hover:text-rose-600 hover:border-rose-200 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {safeTotal > 1 && (
        <div className="flex items-center justify-between pt-0.5">
          {canAddMore ? (
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] text-[#065F46] text-[11px] font-bold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                Add Guest {additionalIds.length + 2} NIC / Passport (Optional)
              </span>
            </button>
          ) : (
            <span className="text-[11px] font-medium text-[#64748B]">
              Maximum {safeTotal} NIC / Passport entries reached for {safeTotal} guests.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
