import { authStorage } from '@/lib/api';
import { PrinterSettings } from './types';

const STORAGE_KEY = 'hotelia_printer_settings_v1';

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  mode: 'BROWSER_IFRAME',
  paperWidth: '80mm',
  autoCut: true,
  openCashDrawerOnCash: true,
  autoPrintOnSettle: false,
  autoPrintKotOnKds: false,
  copies: 1,
  serialBaudRate: 9600,
  headerSubtitle: 'TAX INVOICE / RECEIPT',
  addressOverride: '',
  phoneOverride: '',
  taxId: '',
  footerMessage: 'Thank you for dining with us!',
  showUnitPrice: true,
  showCashier: true,
};

export function getPrinterSettings(): PrinterSettings {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRINTER_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PRINTER_SETTINGS,
      ...parsed,
      copies: Math.max(1, Math.min(5, Number(parsed.copies) || 1)),
      serialBaudRate: Number(parsed.serialBaudRate) || 9600,
    };
  } catch {
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
}

export function savePrinterSettings(settings: PrinterSettings): PrinterSettings {
  const normalized: PrinterSettings = {
    ...DEFAULT_PRINTER_SETTINGS,
    ...settings,
    copies: Math.max(1, Math.min(5, Number(settings.copies) || 1)),
    serialBaudRate: Number(settings.serialBaudRate) || 9600,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      window.dispatchEvent(new CustomEvent('hotelia-printer-settings-updated', { detail: normalized }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return normalized;
}

export function getCurrencyPrefix(currencyCode?: string): string {
  const code = (currencyCode || authStorage.getProperty()?.currency || 'LKR').toUpperCase();
  if (code === 'LKR' || code === 'RS' || code === 'RS.') return 'Rs.';
  if (code === 'USD') return '$';
  if (code === 'EUR') return '€';
  if (code === 'GBP') return '£';
  return `${code} `;
}

export function getPrintPropertyContext() {
  const property = authStorage.getProperty() as any;
  const user = authStorage.getUser();
  const settings = getPrinterSettings();

  return {
    propertyName: property?.name || 'HOTELIA HOSPITALITY',
    propertyAddress: settings.addressOverride || property?.address || '',
    propertyPhone: settings.phoneOverride || property?.phone || '',
    propertyEmail: property?.email || '',
    taxId: settings.taxId || '',
    currency: getCurrencyPrefix(property?.currency),
    taxRate: typeof property?.defaultTaxRate === 'number' ? property.defaultTaxRate : 10,
    cashierName: user?.fullName || user?.username || '',
    settings,
  };
}
