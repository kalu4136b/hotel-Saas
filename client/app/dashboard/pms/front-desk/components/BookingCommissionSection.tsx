'use client';

import React from 'react';
import { Coins } from 'lucide-react';

interface BookingCommissionSectionProps {
  enabled: boolean;
  onEnabledChange: (next: boolean) => void;
  amount: string;
  onAmountChange: (value: string) => void;
  paidNow: boolean;
  onPaidNowChange: (next: boolean) => void;
  notes: string;
  onNotesChange: (value: string) => void;
  currency?: string;
}

export default function BookingCommissionSection({
  enabled,
  onEnabledChange,
  amount,
  onAmountChange,
  paidNow,
  onPaidNowChange,
  notes,
  onNotesChange,
  currency = 'LKR',
}: BookingCommissionSectionProps) {
  const currencyLabel = currency === 'LKR' ? 'Rs.' : currency;

  return (
    <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Coins className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="text-xs font-bold text-[#0F172A]">Commission</div>
            <div className="text-[10.5px] text-[#64748B]">
              Internal hotel payout (not added to guest bill)
            </div>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => onEnabledChange(!enabled)}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
            enabled ? 'bg-[#00C48C]' : 'bg-[#CBD5E1]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
              enabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {enabled && (
        <div className="pt-2 border-t border-amber-200/80 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#334155] mb-1">
                Commission Amount ({currencyLabel}) *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={amount}
                onChange={(e) => onAmountChange(e.target.value)}
                placeholder="500"
                className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#00C48C]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#334155] mb-1">
                Payout Status
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white border border-amber-200 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => onPaidNowChange(false)}
                  className={`py-1.5 rounded-lg transition ${
                    !paidNow
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  Pending
                </button>
                <button
                  type="button"
                  onClick={() => onPaidNowChange(true)}
                  className={`py-1.5 rounded-lg transition ${
                    paidNow
                      ? 'bg-[#00C48C] text-white shadow-2xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  Paid Now
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#334155] mb-1">
              Commission Note (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="Optional note..."
              className="w-full px-3 py-1.5 bg-white border border-amber-200 rounded-xl text-xs focus:outline-none focus:border-[#00C48C]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
