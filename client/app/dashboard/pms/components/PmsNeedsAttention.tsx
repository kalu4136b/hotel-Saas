'use client';

import React from 'react';
import {
  AlertTriangle,
  AlertCircle,
  Info,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { OperationalAlert } from './pmsHubTypes';

interface PmsNeedsAttentionProps {
  alerts: OperationalAlert[];
  onTriggerAlert: (alert: OperationalAlert) => void;
}

export default function PmsNeedsAttention({
  alerts,
  onTriggerAlert,
}: PmsNeedsAttentionProps) {
  const criticalCount = alerts.filter((a) => a.severity === 'CRITICAL').length;
  const warningCount = alerts.filter((a) => a.severity === 'WARNING').length;

  return (
    <section className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle
            className={`w-4 h-4 ${
              criticalCount > 0
                ? 'text-rose-600'
                : warningCount > 0
                ? 'text-amber-500'
                : 'text-[#00C48C]'
            }`}
          />
          <h2 className="text-sm font-bold text-[#0F172A]">Needs Attention</h2>
          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[#475569]">
            {alerts.length}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-semibold">
          {criticalCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
              {criticalCount} Critical
            </span>
          )}
          {warningCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
              {warningCount} Warning
            </span>
          )}
          {alerts.length === 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
              All Clear
            </span>
          )}
        </div>
      </div>

      {alerts.length === 0 ? (
        <div className="px-5 py-6 flex items-center gap-3 text-xs text-[#475569]">
          <div className="w-9 h-9 rounded-xl bg-[#ECFDF5] text-[#00C48C] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="font-bold text-[#0F172A]">
              No active operational exceptions
            </p>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              All arrivals are assigned to ready rooms, no overdue checkouts, and no pending housekeeping blocks.
            </p>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-[#F1F5F9] max-h-72 overflow-y-auto">
          {alerts.map((alert) => {
            const severityStyles =
              alert.severity === 'CRITICAL'
                ? {
                    badge: 'bg-rose-50 text-rose-700 border-rose-200',
                    icon: <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />,
                    row: 'hover:bg-rose-50/30',
                  }
                : alert.severity === 'WARNING'
                ? {
                    badge: 'bg-amber-50 text-amber-700 border-amber-200',
                    icon: <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />,
                    row: 'hover:bg-amber-50/30',
                  }
                : {
                    badge: 'bg-sky-50 text-sky-700 border-sky-200',
                    icon: <Info className="w-4 h-4 text-sky-600 shrink-0" />,
                    row: 'hover:bg-slate-50',
                  };

            return (
              <div
                key={alert.id}
                className={`px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${severityStyles.row}`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5">{severityStyles.icon}</div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border ${severityStyles.badge}`}
                      >
                        {alert.category}
                      </span>
                      {alert.reference && (
                        <span className="font-mono text-[11px] font-bold text-[#0F172A]">
                          {alert.reference}
                        </span>
                      )}
                      {alert.roomNumber && (
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#0F172A] text-white">
                          #{alert.roomNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-[#0F172A] mt-1 truncate">
                      {alert.title}
                    </p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {alert.description}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onTriggerAlert(alert)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:border-[#00C48C] hover:text-[#00C48C] text-[#334155] text-[11px] font-bold transition-colors shrink-0"
                >
                  <span>{alert.actionLabel}</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
