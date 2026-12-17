'use client';

import React, { useEffect, useState } from 'react';
import {
  Printer,
  Usb,
  Cable,
  Globe,
  CheckCircle2,
  AlertCircle,
  Save,
  Scissors,
  Banknote,
  Receipt,
  Zap,
  Unplug,
  RefreshCw,
} from 'lucide-react';
import {
  PrinterSettings,
  PrintTransportMode,
  PaperWidth,
  getPrinterSettings,
  savePrinterSettings,
  getRawPrinterStatus,
  connectSerialPrinter,
  disconnectSerialPrinter,
  connectUsbPrinter,
  disconnectUsbPrinter,
  printThermalTestReceipt,
  openCashDrawerNow,
} from '@/lib/print';

interface PrinterSettingsTabProps {
  onFeedback?: (type: 'success' | 'error', text: string) => void;
}

export default function PrinterSettingsTab({ onFeedback }: PrinterSettingsTabProps) {
  const [settings, setSettings] = useState<PrinterSettings>(() => getPrinterSettings());
  const [hwStatus, setHwStatus] = useState(() => getRawPrinterStatus());
  const [connecting, setConnecting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [localMsg, setLocalMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSettings(getPrinterSettings());
    setHwStatus(getRawPrinterStatus());
  }, []);

  const notify = (type: 'success' | 'error', text: string) => {
    setLocalMsg({ type, text });
    onFeedback?.(type, text);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = savePrinterSettings(settings);
    setSettings(saved);
    notify('success', 'Printer & receipt configuration saved for this POS terminal.');
  };

  const handleConnectSerial = async () => {
    setConnecting(true);
    try {
      const label = await connectSerialPrinter(settings.serialBaudRate);
      setHwStatus(getRawPrinterStatus());
      const next = savePrinterSettings({ ...settings, mode: 'WEB_SERIAL' });
      setSettings(next);
      notify('success', `Connected to ${label}. Direct silent ESC/POS printing is active.`);
    } catch (err: any) {
      notify('error', err?.message || 'Failed to connect Serial thermal printer.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectSerial = async () => {
    await disconnectSerialPrinter();
    setHwStatus(getRawPrinterStatus());
    notify('success', 'Disconnected Serial thermal printer.');
  };

  const handleConnectUsb = async () => {
    setConnecting(true);
    try {
      const label = await connectUsbPrinter();
      setHwStatus(getRawPrinterStatus());
      const next = savePrinterSettings({ ...settings, mode: 'WEB_USB' });
      setSettings(next);
      notify('success', `Connected to ${label}. Direct silent USB ESC/POS printing is active.`);
    } catch (err: any) {
      notify('error', err?.message || 'Failed to connect USB thermal printer.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectUsb = async () => {
    await disconnectUsbPrinter();
    setHwStatus(getRawPrinterStatus());
    notify('success', 'Disconnected USB thermal printer.');
  };

  const handleTestPrint = async () => {
    setTesting(true);
    try {
      savePrinterSettings(settings);
      const res = await printThermalTestReceipt(settings);
      notify('success', res.message || 'Test receipt printed!');
    } catch (err: any) {
      notify('error', err?.message || 'Test print failed. Check printer connection.');
    } finally {
      setTesting(false);
    }
  };

  const handleKickDrawer = async () => {
    try {
      await openCashDrawerNow();
      notify('success', 'Cash drawer kick pulse sent.');
    } catch (err: any) {
      notify('error', err?.message || 'Could not kick cash drawer.');
    }
  };

  const transportOptions: Array<{
    id: PrintTransportMode;
    title: string;
    badge: string;
    desc: string;
    icon: React.ReactNode;
    supported: boolean;
  }> = [
    {
      id: 'BROWSER_IFRAME',
      title: 'Isolated 80mm / 58mm Browser Print',
      badge: 'Works Everywhere',
      desc: 'Prints a clean monochrome thermal layout in a hidden iframe with exact @page roll dimensions — zero dashboard chrome, works on any OS driver or tablet.',
      icon: <Globe className="w-4 h-4 text-[#0284C7]" />,
      supported: true,
    },
    {
      id: 'WEB_USB',
      title: 'Direct USB ESC/POS (Silent)',
      badge: 'No Dialog · Auto-Cut',
      desc: 'Sends native ESC/POS commands straight to a USB thermal printer over Chrome/Edge HTTPS. Razor-sharp printer fonts, auto-cut, and cash drawer kick.',
      icon: <Usb className="w-4 h-4 text-[#00C48C]" />,
      supported: hwStatus.usbSupported,
    },
    {
      id: 'WEB_SERIAL',
      title: 'Direct Serial / COM / Bluetooth ESC/POS',
      badge: 'No Dialog · Auto-Cut',
      desc: 'Best for USB-to-Serial (COM port) thermal printers and paired Bluetooth 80mm/58mm printers on Windows/macOS Chrome or Edge.',
      icon: <Cable className="w-4 h-4 text-[#7C3AED]" />,
      supported: hwStatus.serialSupported,
    },
  ];

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
            <Printer className="w-4 h-4 text-[#00C48C]" />
            <span>Thermal Printers, Receipt Layout &amp; Cash Drawer</span>
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Configure this cashier or kitchen terminal for 80mm / 58mm thermal printing. Settings are saved per terminal so Cashier, Bar, and Kitchen stations can run independently.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={testing}
            onClick={handleTestPrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F172A] text-xs font-bold shadow-2xs disabled:opacity-50"
          >
            {testing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5 text-[#00C48C]" />}
            <span>Print Test Receipt</span>
          </button>

          {(settings.mode === 'WEB_USB' || settings.mode === 'WEB_SERIAL') && (
            <button
              type="button"
              onClick={handleKickDrawer}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold"
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Test Drawer</span>
            </button>
          )}
        </div>
      </div>

      {localMsg && (
        <div
          className={`p-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-semibold ${
            localMsg.type === 'success'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {localMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#00C48C]" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
          )}
          <span>{localMsg.text}</span>
        </div>
      )}

      {/* 1. Transport Mode Selection */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#334155]">
            1. Thermal Print Engine Mode
          </h3>
          <span className="text-[11px] text-[#64748B]">
            Automatic fallback to Isolated 80mm Print if USB/Serial is disconnected
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {transportOptions.map((opt) => {
            const active = settings.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSettings({ ...settings, mode: opt.id })}
                className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 ${
                  active
                    ? 'border-[#00C48C] bg-[#ECFDF5]/60 ring-2 ring-[#00C48C]/20'
                    : 'border-[#E2E8F0] bg-[#F8FAFC]/50 hover:bg-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="p-2 rounded-xl bg-white border border-[#E2E8F0] shadow-2xs">
                      {opt.icon}
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#E2E8F0] text-[#334155]">
                      {opt.badge}
                    </span>
                  </div>
                  <div className="text-xs font-extrabold text-[#0F172A]">{opt.title}</div>
                  <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed">{opt.desc}</p>
                </div>
                {!opt.supported && (
                  <div className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                    Requires Chrome or Edge over HTTPS
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Direct Hardware Pairing Strip */}
        {settings.mode === 'WEB_USB' && (
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#0F172A] flex items-center gap-2">
                <Usb className="w-4 h-4 text-[#00C48C]" />
                <span>
                  {hwStatus.usbConnected
                    ? `Connected: ${hwStatus.usbLabel}`
                    : 'No USB Thermal Printer Paired Yet'}
                </span>
              </div>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Plug in your 80mm Epson / Xprinter / Rongta / Bixolon USB printer and click Pair USB Printer.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {hwStatus.usbConnected && (
                <button
                  type="button"
                  onClick={handleDisconnectUsb}
                  className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1.5"
                >
                  <Unplug className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              )}
              <button
                type="button"
                disabled={connecting || !hwStatus.usbSupported}
                onClick={handleConnectUsb}
                className="px-4 py-2 rounded-xl bg-[#00C48C] hover:bg-[#00A877] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{connecting ? 'Pairing...' : hwStatus.usbConnected ? 'Switch USB Printer' : 'Pair USB Printer'}</span>
              </button>
            </div>
          </div>
        )}

        {settings.mode === 'WEB_SERIAL' && (
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[#0F172A] flex items-center gap-2">
                <Cable className="w-4 h-4 text-[#7C3AED]" />
                <span>
                  {hwStatus.serialConnected
                    ? `Connected: ${hwStatus.serialLabel}`
                    : 'No Serial / COM Printer Connected'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
                <span>Baud Rate:</span>
                <select
                  value={settings.serialBaudRate}
                  onChange={(e) =>
                    setSettings({ ...settings, serialBaudRate: Number(e.target.value) })
                  }
                  className="px-2 py-1 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] font-mono font-bold text-[11px]"
                >
                  <option value={9600}>9600 (Standard)</option>
                  <option value={19200}>19200</option>
                  <option value={38400}>38400</option>
                  <option value={115200}>115200 (High Speed)</option>
                </select>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {hwStatus.serialConnected && (
                <button
                  type="button"
                  onClick={handleDisconnectSerial}
                  className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1.5"
                >
                  <Unplug className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              )}
              <button
                type="button"
                disabled={connecting || !hwStatus.serialSupported}
                onClick={handleConnectSerial}
                className="px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{connecting ? 'Connecting...' : hwStatus.serialConnected ? 'Switch Port' : 'Connect COM / Serial'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. Paper Width, Automation & Hardware Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5 text-[#00C48C]" />
            <span>2. Paper Roll &amp; Hardware Behavior</span>
          </h3>

          <div className="grid grid-cols-2 gap-3">
            {(['80mm', '58mm'] as PaperWidth[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setSettings({ ...settings, paperWidth: w })}
                className={`p-3 rounded-xl border text-left transition ${
                  settings.paperWidth === w
                    ? 'border-[#00C48C] bg-[#ECFDF5] text-[#065F46]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                }`}
              >
                <div className="text-sm font-black">{w} Thermal Roll</div>
                <div className="text-[11px] opacity-80">
                  {w === '80mm' ? 'Standard POS (48 chars/line)' : 'Compact / Mobile (32 chars/line)'}
                </div>
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">
              Receipt Copies per Print
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={settings.copies}
              onChange={(e) =>
                setSettings({ ...settings, copies: Math.max(1, Math.min(5, Number(e.target.value) || 1)) })
              }
              className="w-28 px-3 py-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-xs font-mono font-bold text-[#0F172A]"
            />
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[#F1F5F9]">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-[#0F172A]">Auto-Cut Paper after Print</div>
                <div className="text-[11px] text-[#64748B]">Sends ESC/POS partial cut command (GS V) in direct mode.</div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoCut}
                onChange={(e) => setSettings({ ...settings, autoCut: e.target.checked })}
                className="w-4 h-4 accent-[#00C48C]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-[#0F172A]">Open Cash Drawer on Cash Settlement</div>
                <div className="text-[11px] text-[#64748B]">Triggers RJ-11 drawer kick pulse when a cash receipt prints.</div>
              </div>
              <input
                type="checkbox"
                checked={settings.openCashDrawerOnCash}
                onChange={(e) =>
                  setSettings({ ...settings, openCashDrawerOnCash: e.target.checked })
                }
                className="w-4 h-4 accent-[#00C48C]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-[#0F172A]">Auto-Print Receipt on Payment Settle</div>
                <div className="text-[11px] text-[#64748B]">Automatically dispatches the receipt immediately after confirming payment in POS.</div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoPrintOnSettle}
                onChange={(e) =>
                  setSettings({ ...settings, autoPrintOnSettle: e.target.checked })
                }
                className="w-4 h-4 accent-[#00C48C]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-[#0F172A]">Auto-Print Incoming KOT on KDS Screen</div>
                <div className="text-[11px] text-[#64748B]">Silently prints new kitchen tickets on this terminal when Direct USB/Serial ESC/POS is active.</div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoPrintKotOnKds}
                onChange={(e) =>
                  setSettings({ ...settings, autoPrintKotOnKds: e.target.checked })
                }
                className="w-4 h-4 accent-[#00C48C]"
              />
            </label>
          </div>
        </div>

        {/* 3. Receipt Branding & Content */}
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5 text-[#00C48C]" />
            <span>3. Receipt Header, Tax ID &amp; Footer</span>
          </h3>

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">
              Document Heading
            </label>
            <input
              type="text"
              value={settings.headerSubtitle}
              onChange={(e) => setSettings({ ...settings, headerSubtitle: e.target.value })}
              placeholder="TAX INVOICE / RECEIPT"
              className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#334155] mb-1">
                Receipt Phone (Optional Override)
              </label>
              <input
                type="text"
                value={settings.phoneOverride}
                onChange={(e) => setSettings({ ...settings, phoneOverride: e.target.value })}
                placeholder="+94 81 222 3344"
                className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#334155] mb-1">
                VAT / TIN Registration No.
              </label>
              <input
                type="text"
                value={settings.taxId}
                onChange={(e) => setSettings({ ...settings, taxId: e.target.value })}
                placeholder="e.g. 114567890-7000"
                className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-xs font-mono font-medium text-[#0F172A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">
              Property Address Line (Optional Override)
            </label>
            <input
              type="text"
              value={settings.addressOverride}
              onChange={(e) => setSettings({ ...settings, addressOverride: e.target.value })}
              placeholder="No. 45, Peradeniya Road, Kandy"
              className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">
              Footer Thank-You Message
            </label>
            <input
              type="text"
              value={settings.footerMessage}
              onChange={(e) => setSettings({ ...settings, footerMessage: e.target.value })}
              placeholder="Thank you for dining with us!"
              className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
            />
          </div>

          <div className="flex flex-wrap gap-5 pt-2 border-t border-[#F1F5F9]">
            <label className="flex items-center gap-2 text-xs font-semibold text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showUnitPrice}
                onChange={(e) => setSettings({ ...settings, showUnitPrice: e.target.checked })}
                className="w-4 h-4 accent-[#00C48C]"
              />
              <span>Show unit price for Qty &gt; 1</span>
            </label>

            <label className="flex items-center gap-2 text-xs font-semibold text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showCashier}
                onChange={(e) => setSettings({ ...settings, showCashier: e.target.checked })}
                className="w-4 h-4 accent-[#00C48C]"
              />
              <span>Show cashier name on receipt</span>
            </label>
          </div>
        </div>
      </div>

      {/* Browser Kiosk Tip + Save Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4">
        <div className="text-[11px] text-[#475569]">
          <strong className="text-[#0F172A]">Pro Tip for Browser Driver Mode:</strong> When using Windows/macOS thermal drivers, set your printer default paper size to <strong>80mm Continuous</strong> and turn off <em>Headers &amp; Footers</em> once in the Chrome print dialog (or launch Chrome with <code className="px-1 py-0.5 rounded bg-white border border-[#E2E8F0] font-mono">--kiosk-printing</code>). For zero-dialog printing with auto-cut &amp; cash drawer kick, switch to <strong>Direct USB or Serial ESC/POS</strong> above.
        </div>

        <button
          type="submit"
          className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00C48C] hover:bg-[#00A877] text-white text-xs font-bold shadow-xs transition"
        >
          <Save className="w-4 h-4" />
          <span>Save Printer Settings</span>
        </button>
      </div>
    </form>
  );
}
