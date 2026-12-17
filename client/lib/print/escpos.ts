import { PrinterSettings, ThermalKotData, ThermalReceiptData } from './types';

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/**
 * Maps common Unicode punctuation/symbols to crisp ASCII so standard
 * 80mm/58mm ESC/POS thermal printers (CP437/PC850) never output garbled bytes.
 */
function sanitizeAscii(input: string): string {
  return (input || '')
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, '*')
    .replace(/[×]/g, 'x')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/€/g, 'EUR ')
    .replace(/£/g, 'GBP ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatAmount(amount: number, currency = 'Rs.'): string {
  const prefix = sanitizeAscii(currency);
  const formatted = Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return prefix.endsWith(' ') ? `${prefix}${formatted}` : `${prefix} ${formatted}`;
}

function formatDateTime(date?: Date | string): string {
  const d = date ? new Date(date) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toLocaleString();
  return d.toLocaleString('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

class EscPosBuilder {
  private chunks: number[] = [];
  private readonly cols: number;

  constructor(paperWidth: '80mm' | '58mm') {
    this.cols = paperWidth === '58mm' ? 32 : 48;
  }

  raw(...bytes: number[]): this {
    this.chunks.push(...bytes);
    return this;
  }

  init(): this {
    return this.raw(ESC, 0x40); // ESC @ - Initialize printer
  }

  align(mode: 'left' | 'center' | 'right'): this {
    const n = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return this.raw(ESC, 0x61, n);
  }

  bold(on: boolean): this {
    return this.raw(ESC, 0x45, on ? 1 : 0);
  }

  size(mode: 'normal' | 'double-height' | 'double-width' | 'double'): this {
    const map = {
      normal: 0x00,
      'double-height': 0x01,
      'double-width': 0x10,
      double: 0x11,
    };
    return this.raw(GS, 0x21, map[mode]);
  }

  text(str: string): this {
    const clean = sanitizeAscii(str);
    for (let i = 0; i < clean.length; i++) {
      this.chunks.push(clean.charCodeAt(i));
    }
    return this;
  }

  line(str = ''): this {
    if (str) this.text(str);
    this.chunks.push(LF);
    return this;
  }

  wrappedLines(str: string, maxWidth = this.cols): this {
    const clean = sanitizeAscii(str);
    if (!clean) return this;
    const words = clean.split(' ');
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word.slice(0, maxWidth);
      } else if (current.length + 1 + word.length <= maxWidth) {
        current += ' ' + word;
      } else {
        this.line(current);
        current = word.slice(0, maxWidth);
      }
    }
    if (current) this.line(current);
    return this;
  }

  hr(char: '-' | '=' = '-'): this {
    return this.line(char.repeat(this.cols));
  }

  leftRight(left: string, right: string): this {
    const l = sanitizeAscii(left);
    const r = sanitizeAscii(right);
    const minGap = 1;
    const maxLeft = Math.max(4, this.cols - r.length - minGap);
    if (l.length <= maxLeft) {
      const spaces = Math.max(1, this.cols - l.length - r.length);
      return this.line(`${l}${' '.repeat(spaces)}${r}`);
    }
    // Wrap long left text and place right value on last line
    const firstPart = l.slice(0, maxLeft);
    const rest = l.slice(maxLeft).trim();
    this.line(firstPart);
    if (rest.length + r.length + 1 <= this.cols) {
      const spaces = this.cols - rest.length - r.length;
      return this.line(`${rest}${' '.repeat(spaces)}${r}`);
    }
    this.wrappedLines(rest);
    const spaces = Math.max(0, this.cols - r.length);
    return this.line(`${' '.repeat(spaces)}${r}`);
  }

  feed(lines = 3): this {
    return this.raw(ESC, 0x64, Math.max(1, Math.min(10, lines)));
  }

  cut(): this {
    // GS V 66 3 - Feed paper and partial cut (most universally supported)
    return this.raw(GS, 0x56, 0x42, 0x03);
  }

  kickCashDrawer(): this {
    // ESC p 0 25 250 - Pulse pin 2 for RJ-11 cash drawer
    return this.raw(ESC, 0x70, 0x00, 0x19, 0xfa);
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.chunks);
  }
}

export function buildCashDrawerKickBytes(): Uint8Array {
  return new EscPosBuilder('80mm').init().kickCashDrawer().toUint8Array();
}

export function buildEscPosReceipt(
  data: ThermalReceiptData,
  settings: PrinterSettings,
): Uint8Array {
  const b = new EscPosBuilder(settings.paperWidth);
  const currency = data.currency || 'Rs.';

  b.init();

  // Optional Cash Drawer Kick on CASH payment
  if (
    settings.openCashDrawerOnCash &&
    data.documentType === 'RECEIPT' &&
    data.paymentMethod?.toUpperCase() === 'CASH'
  ) {
    b.kickCashDrawer();
  }

  // Header
  b.align('center').bold(true).size('double-height');
  b.wrappedLines(data.propertyName.toUpperCase());
  b.size('normal').bold(false);

  if (data.propertyAddress) {
    b.wrappedLines(data.propertyAddress);
  }
  if (data.propertyPhone) {
    b.line(`Tel: ${data.propertyPhone}`);
  }
  if (data.taxId) {
    b.line(`VAT / TIN: ${data.taxId}`);
  }

  const docTitle =
    data.documentType === 'GUEST_CHECK'
      ? 'GUEST CHECK / PRO-FORMA BILL'
      : data.documentType === 'REPRINT'
      ? 'TAX INVOICE (REPRINT)'
      : data.headerSubtitle || settings.headerSubtitle || 'TAX INVOICE / RECEIPT';

  b.line('');
  b.bold(true).line(docTitle).bold(false);
  if (data.documentType === 'REPRINT') {
    b.line('*** DUPLICATE COPY ***');
  }
  b.hr('=');

  // Metadata
  b.align('left');
  if (data.receiptNumber) b.leftRight('Receipt #:', data.receiptNumber);
  if (data.billNumber) b.leftRight('Bill #:', data.billNumber);
  if (data.orderNumber) b.leftRight('Order #:', data.orderNumber);
  if (data.tableOrArea) b.leftRight('Table / Area:', data.tableOrArea);
  if (data.customerName) b.leftRight('Guest:', data.customerName);
  if (settings.showCashier && data.cashierName) {
    b.leftRight('Cashier:', data.cashierName);
  }
  b.leftRight('Date:', formatDateTime(data.date));
  b.hr('-');

  // Column header
  b.bold(true).leftRight('QTY  ITEM', 'AMOUNT').bold(false);
  b.hr('-');

  // Line items
  for (const item of data.items) {
    const qtyLabel = `${item.quantity}x ${item.name}`;
    const lineTotal = formatAmount(item.total, currency);
    b.leftRight(qtyLabel, lineTotal);
    if (settings.showUnitPrice && item.quantity > 1) {
      b.line(`     @ ${formatAmount(item.unitPrice, currency)} each`);
    }
    if (item.notes) {
      b.wrappedLines(`     Note: ${item.notes}`);
    }
  }

  b.hr('-');

  // Totals
  b.leftRight('Subtotal:', formatAmount(data.subtotal, currency));
  if (data.discount && data.discount > 0) {
    b.leftRight('Discount:', `-${formatAmount(data.discount, currency)}`);
  }
  if (data.serviceCharge && data.serviceCharge > 0) {
    b.leftRight('Service Charge:', formatAmount(data.serviceCharge, currency));
  }
  const taxLabel =
    typeof data.taxRate === 'number' ? `VAT (${data.taxRate}%):` : 'Tax / VAT:';
  b.leftRight(taxLabel, formatAmount(data.taxAmount, currency));

  b.hr('=');
  b.bold(true).size('double-height');
  const totalLabel = data.documentType === 'GUEST_CHECK' ? 'TOTAL DUE:' : 'TOTAL PAID:';
  b.leftRight(totalLabel, formatAmount(data.total, currency));
  b.size('normal').bold(false);
  b.hr('=');

  // Settlement details
  if (data.documentType !== 'GUEST_CHECK' && data.paymentMethod) {
    const methodLabel =
      data.paymentMethod === 'ROOM_CHARGE'
        ? 'CHARGED TO ROOM FOLIO'
        : data.cardLast4
        ? `${data.paymentMethod} (****${data.cardLast4})`
        : data.paymentMethod;
    b.leftRight('Payment Method:', methodLabel);
    if (typeof data.amountPaid === 'number' && data.amountPaid > 0) {
      b.leftRight('Amount Tendered:', formatAmount(data.amountPaid, currency));
    }
    if (typeof data.changeGiven === 'number' && data.changeGiven > 0) {
      b.leftRight('Change Given:', formatAmount(data.changeGiven, currency));
    }
    if (data.transactionRef) {
      b.wrappedLines(`Ref: ${data.transactionRef}`);
    }
  } else if (data.documentType === 'GUEST_CHECK') {
    b.line('');
    b.line('Room No: ______________________');
    b.line('Guest Name: ___________________');
    b.line('Signature: ____________________');
    b.line('');
    b.align('center').line('*** NOT A PAYMENT RECEIPT ***');
  }

  // Footer
  b.align('center');
  b.hr('-');
  const footer = data.footerMessage || settings.footerMessage || 'Thank you for dining with us!';
  b.wrappedLines(footer);
  b.line('Powered by Hotelia POS');

  b.feed(4);
  if (settings.autoCut) {
    b.cut();
  }

  return b.toUint8Array();
}

export function buildEscPosKot(
  data: ThermalKotData,
  settings: PrinterSettings,
): Uint8Array {
  const b = new EscPosBuilder(settings.paperWidth);

  b.init();
  b.align('center').bold(true).size('double');
  b.line('KITCHEN ORDER');
  b.size('double-height');
  b.line(data.kotNumber);
  b.size('normal');

  if (data.isReprint) {
    b.line('*** REPRINT ***');
  }

  b.hr('=');
  b.size('double-height').bold(true);
  b.line(data.tableOrArea.toUpperCase());
  b.size('normal').bold(false);
  b.hr('=');

  b.align('left');
  if (data.orderNumber) b.leftRight('Order #:', data.orderNumber);
  if (data.orderType) b.leftRight('Type:', data.orderType);
  if (data.waiterOrCashier) b.leftRight('Server:', data.waiterOrCashier);
  b.leftRight('Time:', formatDateTime(data.createdAt));
  b.hr('-');

  b.bold(true).line('QTY   DISH / ITEM').bold(false);
  b.hr('-');

  for (const item of data.items) {
    b.bold(true).size('double-height');
    b.wrappedLines(`${item.quantity}x  ${item.name}`);
    b.size('normal').bold(false);
    if (item.notes) {
      b.wrappedLines(`   >> NOTE: ${item.notes}`);
    }
  }

  if (data.orderNotes) {
    b.hr('-');
    b.bold(true).line('ORDER NOTES:').bold(false);
    b.wrappedLines(data.orderNotes);
  }

  b.hr('=');
  b.align('center').line(`Dispatched: ${formatDateTime(data.createdAt)}`);
  b.feed(4);
  if (settings.autoCut) {
    b.cut();
  }

  return b.toUint8Array();
}

export function buildEscPosTestTicket(
  propertyName: string,
  settings: PrinterSettings,
): Uint8Array {
  const cols = settings.paperWidth === '58mm' ? 32 : 48;
  const ruler = '1234567890'.repeat(Math.ceil(cols / 10)).slice(0, cols);
  const b = new EscPosBuilder(settings.paperWidth);

  b.init();
  b.align('center').bold(true).size('double-height');
  b.wrappedLines(propertyName.toUpperCase());
  b.size('normal').bold(false);
  b.line('PRINTER ALIGNMENT TEST');
  b.hr('=');
  b.align('left');
  b.leftRight('Paper Width:', settings.paperWidth);
  b.leftRight('Columns:', `${cols} chars`);
  b.leftRight('Transport:', settings.mode);
  b.leftRight('Auto Cut:', settings.autoCut ? 'ON' : 'OFF');
  b.leftRight('Time:', formatDateTime());
  b.hr('-');
  b.line('Width Ruler (should fit 1 line):');
  b.line(ruler);
  b.hr('-');
  b.leftRight('1x Sample Dish Item', 'Rs. 1,400.00');
  b.leftRight('2x Espresso Double', 'Rs. 1,200.00');
  b.hr('=');
  b.bold(true).leftRight('TEST TOTAL:', 'Rs. 2,600.00').bold(false);
  b.align('center').line('');
  b.line('Printer Ready - Hotelia POS');
  b.feed(4);
  if (settings.autoCut) {
    b.cut();
  }

  return b.toUint8Array();
}
