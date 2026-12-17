export type PaperWidth = '80mm' | '58mm';

export type PrintTransportMode = 'BROWSER_IFRAME' | 'WEB_SERIAL' | 'WEB_USB';

export interface PrinterSettings {
  mode: PrintTransportMode;
  paperWidth: PaperWidth;
  autoCut: boolean;
  openCashDrawerOnCash: boolean;
  autoPrintOnSettle: boolean;
  autoPrintKotOnKds: boolean;
  copies: number;
  serialBaudRate: number;
  headerSubtitle: string;
  addressOverride: string;
  phoneOverride: string;
  taxId: string;
  footerMessage: string;
  showUnitPrice: boolean;
  showCashier: boolean;
}

export interface ThermalReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
  total: number;
  notes?: string;
}

export interface ThermalReceiptData {
  documentType: 'RECEIPT' | 'GUEST_CHECK' | 'REPRINT';
  propertyName: string;
  propertyAddress?: string;
  propertyPhone?: string;
  propertyEmail?: string;
  taxId?: string;
  headerSubtitle?: string;
  receiptNumber?: string;
  billNumber?: string;
  orderNumber?: string;
  tableOrArea?: string;
  orderType?: string;
  customerName?: string;
  cashierName?: string;
  date?: Date | string;
  currency?: string;
  items: ThermalReceiptItem[];
  subtotal: number;
  discount?: number;
  serviceCharge?: number;
  taxRate?: number;
  taxAmount: number;
  total: number;
  paymentMethod?: string;
  amountPaid?: number;
  changeGiven?: number;
  transactionRef?: string;
  cardLast4?: string;
  notes?: string;
  footerMessage?: string;
}

export interface ThermalKotItem {
  name: string;
  quantity: number;
  notes?: string;
}

export interface ThermalKotData {
  propertyName?: string;
  kotNumber: string;
  orderNumber?: string;
  tableOrArea: string;
  orderType?: string;
  waiterOrCashier?: string;
  createdAt?: Date | string;
  status?: string;
  isReprint?: boolean;
  items: ThermalKotItem[];
  orderNotes?: string;
}

export interface PrintResult {
  ok: boolean;
  transport: PrintTransportMode;
  fallbackUsed?: boolean;
  message?: string;
}

export interface A4DomPrintOptions {
  title: string;
  subtitle?: string;
  propertyName?: string;
  propertyMeta?: string;
  orientation?: 'portrait' | 'landscape';
  showHeader?: boolean;
  extraCss?: string;
}
