import { printDomElementAsA4 } from './a4HtmlTemplate';
import {
  buildCashDrawerKickBytes,
  buildEscPosKot,
  buildEscPosReceipt,
  buildEscPosTestTicket,
} from './escpos';
import { printIsolatedHtml } from './iframePrinter';
import {
  connectSerialPrinter,
  connectUsbPrinter,
  disconnectSerialPrinter,
  disconnectUsbPrinter,
  getRawPrinterStatus,
  isWebSerialSupported,
  isWebUsbSupported,
  writeRawBytes,
} from './rawTransport';
import {
  DEFAULT_PRINTER_SETTINGS,
  getCurrencyPrefix,
  getPrinterSettings,
  getPrintPropertyContext,
  savePrinterSettings,
} from './settings';
import {
  buildThermalKotHtml,
  buildThermalReceiptHtml,
  buildThermalTestHtml,
} from './thermalHtmlTemplate';
import {
  A4DomPrintOptions,
  PrinterSettings,
  PrintResult,
  ThermalKotData,
  ThermalReceiptData,
} from './types';

export * from './types';
export {
  DEFAULT_PRINTER_SETTINGS,
  getPrinterSettings,
  savePrinterSettings,
  getPrintPropertyContext,
  getCurrencyPrefix,
  connectSerialPrinter,
  disconnectSerialPrinter,
  connectUsbPrinter,
  disconnectUsbPrinter,
  getRawPrinterStatus,
  isWebSerialSupported,
  isWebUsbSupported,
  printDomElementAsA4,
  buildThermalReceiptHtml,
  buildThermalKotHtml,
};

/**
 * Unified Thermal Receipt / Guest Check printer.
 * Uses direct ESC/POS (WebSerial / WebUSB) if configured & connected;
 * falls back seamlessly to the isolated 80mm/58mm iframe print engine.
 */
export async function printThermalReceipt(
  data: ThermalReceiptData,
  overrideSettings?: Partial<PrinterSettings>,
): Promise<PrintResult> {
  const settings: PrinterSettings = {
    ...getPrinterSettings(),
    ...overrideSettings,
  };

  if (settings.mode === 'WEB_SERIAL' || settings.mode === 'WEB_USB') {
    try {
      const bytes = buildEscPosReceipt(data, settings);
      const copies = Math.max(1, Math.min(5, settings.copies || 1));
      for (let c = 0; c < copies; c++) {
        await writeRawBytes(bytes, settings.mode, settings.serialBaudRate);
      }
      return {
        ok: true,
        transport: settings.mode,
        message: `Printed directly via ${settings.mode === 'WEB_SERIAL' ? 'Serial' : 'USB'} ESC/POS`,
      };
    } catch (err: any) {
      // Graceful fallback to isolated 80mm iframe so cashier is never blocked
      console.warn('[Hotelia Print] Direct ESC/POS failed, falling back to isolated 80mm browser print:', err);
      const html = buildThermalReceiptHtml(data, settings);
      await printIsolatedHtml(html);
      return {
        ok: true,
        transport: 'BROWSER_IFRAME',
        fallbackUsed: true,
        message: err?.message || 'Direct thermal printer unavailable — used clean 80mm browser print.',
      };
    }
  }

  const html = buildThermalReceiptHtml(data, settings);
  await printIsolatedHtml(html);
  return {
    ok: true,
    transport: 'BROWSER_IFRAME',
  };
}

/**
 * Unified Kitchen Order Ticket (KOT) thermal printer.
 */
export async function printThermalKot(
  data: ThermalKotData,
  overrideSettings?: Partial<PrinterSettings>,
): Promise<PrintResult> {
  const settings: PrinterSettings = {
    ...getPrinterSettings(),
    ...overrideSettings,
  };

  if (settings.mode === 'WEB_SERIAL' || settings.mode === 'WEB_USB') {
    try {
      const bytes = buildEscPosKot(data, settings);
      await writeRawBytes(bytes, settings.mode, settings.serialBaudRate);
      return {
        ok: true,
        transport: settings.mode,
      };
    } catch (err: any) {
      console.warn('[Hotelia Print] Direct KOT ESC/POS failed, falling back to browser print:', err);
      const html = buildThermalKotHtml(data, settings);
      await printIsolatedHtml(html);
      return {
        ok: true,
        transport: 'BROWSER_IFRAME',
        fallbackUsed: true,
        message: err?.message,
      };
    }
  }

  const html = buildThermalKotHtml(data, settings);
  await printIsolatedHtml(html);
  return {
    ok: true,
    transport: 'BROWSER_IFRAME',
  };
}

/**
 * Prints an alignment & transport test receipt (used in Settings > Printers).
 */
export async function printThermalTestReceipt(
  overrideSettings?: Partial<PrinterSettings>,
): Promise<PrintResult> {
  const ctx = getPrintPropertyContext();
  const settings: PrinterSettings = {
    ...ctx.settings,
    ...overrideSettings,
  };

  if (settings.mode === 'WEB_SERIAL' || settings.mode === 'WEB_USB') {
    const bytes = buildEscPosTestTicket(ctx.propertyName, settings);
    await writeRawBytes(bytes, settings.mode, settings.serialBaudRate);
    return {
      ok: true,
      transport: settings.mode,
      message: 'Test receipt sent directly via raw ESC/POS!',
    };
  }

  const html = buildThermalTestHtml(ctx.propertyName, settings);
  await printIsolatedHtml(html);
  return {
    ok: true,
    transport: 'BROWSER_IFRAME',
    message: 'Clean 80mm/58mm test receipt opened in print preview.',
  };
}

/**
 * Sends a standalone RJ-11 cash drawer open pulse to a connected direct ESC/POS printer.
 */
export async function openCashDrawerNow(): Promise<void> {
  const settings = getPrinterSettings();
  if (settings.mode !== 'WEB_SERIAL' && settings.mode !== 'WEB_USB') {
    throw new Error('Cash drawer kick requires Direct ESC/POS (WebUSB or WebSerial) mode.');
  }
  const bytes = buildCashDrawerKickBytes();
  await writeRawBytes(bytes, settings.mode, settings.serialBaudRate);
}

/**
 * Helper to print an A4 DOM ref cleanly with property metadata automatically populated.
 */
export async function printA4Document(
  element: HTMLElement | null,
  options: Omit<A4DomPrintOptions, 'propertyName' | 'propertyMeta'> & {
    propertyName?: string;
    propertyMeta?: string;
  },
): Promise<void> {
  const ctx = getPrintPropertyContext();
  const propertyMeta =
    options.propertyMeta ??
    [ctx.propertyAddress, ctx.propertyPhone, ctx.propertyEmail].filter(Boolean).join(' · ');

  await printDomElementAsA4(element, {
    ...options,
    propertyName: options.propertyName || ctx.propertyName,
    propertyMeta,
  });
}
