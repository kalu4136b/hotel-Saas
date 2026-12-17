import { PrinterSettings, ThermalKotData, ThermalReceiptData } from './types';

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(amount: number, currency = 'Rs.'): string {
  const formatted = Number(amount || 0).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency.endsWith(' ') ? `${currency}${formatted}` : `${currency} ${formatted}`;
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

function getBaseThermalCss(paperWidth: '80mm' | '58mm'): string {
  const is58 = paperWidth === '58mm';
  const pageMm = is58 ? '58mm' : '80mm';
  const contentMm = is58 ? '50mm' : '72mm';
  const baseFontPx = is58 ? '10.5px' : '12px';

  return `
    @page {
      size: ${pageMm} auto;
      margin: 0mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      width: ${pageMm};
      background: #ffffff !important;
      color: #000000 !important;
      font-family: 'Courier New', 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace;
      font-size: ${baseFontPx};
      line-height: 1.35;
      font-weight: 500;
    }
    .ticket {
      width: ${contentMm};
      margin: 0 auto;
      padding: 3mm 1.5mm 6mm 1.5mm;
      background: #ffffff;
      color: #000000;
    }
    .center { text-align: center; }
    .right { text-align: right; }
    .left { text-align: left; }
    .bold { font-weight: 700; }
    .extrabold { font-weight: 800; }
    .upper { text-transform: uppercase; }
    .brand {
      font-size: ${is58 ? '14px' : '16px'};
      font-weight: 800;
      letter-spacing: 0.5px;
      margin-bottom: 2px;
    }
    .sub-meta {
      font-size: ${is58 ? '9.5px' : '10.5px'};
      line-height: 1.3;
    }
    .doc-badge {
      display: inline-block;
      margin-top: 4px;
      padding: 2px 6px;
      border-top: 1px solid #000;
      border-bottom: 1px solid #000;
      font-size: ${is58 ? '10px' : '11px'};
      font-weight: 800;
      letter-spacing: 0.6px;
    }
    .hr-dashed {
      border: 0;
      border-top: 1px dashed #000;
      margin: 6px 0;
    }
    .hr-solid {
      border: 0;
      border-top: 1.5px solid #000;
      margin: 6px 0;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      margin: 2px 0;
    }
    .row .lbl {
      flex: 1 1 auto;
      word-break: break-word;
    }
    .row .val {
      flex: 0 0 auto;
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .item-block {
      margin: 4px 0;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .item-sub {
      font-size: ${is58 ? '9px' : '10px'};
      padding-left: 14px;
    }
    .total-row {
      font-size: ${is58 ? '13px' : '15px'};
      font-weight: 800;
      margin: 4px 0;
    }
    .kot-header {
      font-size: ${is58 ? '15px' : '18px'};
      font-weight: 800;
      letter-spacing: 0.6px;
    }
    .kot-table-box {
      border: 2px solid #000;
      padding: 4px 6px;
      margin: 6px 0;
      font-size: ${is58 ? '14px' : '17px'};
      font-weight: 800;
      text-align: center;
      text-transform: uppercase;
    }
    .kot-item {
      font-size: ${is58 ? '13px' : '15px'};
      font-weight: 800;
      margin: 5px 0 2px 0;
      page-break-inside: avoid;
    }
    .kot-note {
      font-size: ${is58 ? '10.5px' : '11.5px'};
      font-weight: 700;
      padding: 2px 4px;
      margin: 2px 0 4px 10px;
      border-left: 2px solid #000;
    }
    .sig-line {
      margin-top: 14px;
      border-bottom: 1px dashed #000;
      height: 16px;
    }
    .sig-label {
      font-size: ${is58 ? '9px' : '10px'};
      margin-top: 2px;
    }
    .footer {
      margin-top: 8px;
      font-size: ${is58 ? '9.5px' : '10.5px'};
      text-align: center;
    }
    .page-break {
      page-break-after: always;
      break-after: page;
    }
  `;
}

export function buildThermalReceiptHtml(
  data: ThermalReceiptData,
  settings: PrinterSettings,
): string {
  const currency = data.currency || 'Rs.';
  const docTitle =
    data.documentType === 'GUEST_CHECK'
      ? 'GUEST CHECK / PRO-FORMA BILL'
      : data.documentType === 'REPRINT'
      ? 'TAX INVOICE (REPRINT)'
      : data.headerSubtitle || settings.headerSubtitle || 'TAX INVOICE / RECEIPT';

  const itemsHtml = data.items
    .map((item) => {
      const unitSub =
        settings.showUnitPrice && item.quantity > 1
          ? `<div class="item-sub">@ ${escapeHtml(formatMoney(item.unitPrice, currency))} each</div>`
          : '';
      const noteSub = item.notes
        ? `<div class="item-sub">Note: ${escapeHtml(item.notes)}</div>`
        : '';
      return `
        <div class="item-block">
          <div class="row">
            <span class="lbl bold">${escapeHtml(item.quantity)}x ${escapeHtml(item.name)}</span>
            <span class="val bold">${escapeHtml(formatMoney(item.total, currency))}</span>
          </div>
          ${unitSub}
          ${noteSub}
        </div>
      `;
    })
    .join('');

  const paymentMethodLabel =
    data.paymentMethod === 'ROOM_CHARGE'
      ? 'CHARGED TO ROOM FOLIO'
      : data.cardLast4
      ? `${data.paymentMethod} (****${data.cardLast4})`
      : data.paymentMethod || '';

  const settlementHtml =
    data.documentType !== 'GUEST_CHECK' && paymentMethodLabel
      ? `
        <div class="row">
          <span class="lbl">Payment Method:</span>
          <span class="val bold">${escapeHtml(paymentMethodLabel)}</span>
        </div>
        ${
          typeof data.amountPaid === 'number' && data.amountPaid > 0
            ? `<div class="row"><span class="lbl">Amount Tendered:</span><span class="val">${escapeHtml(formatMoney(data.amountPaid, currency))}</span></div>`
            : ''
        }
        ${
          typeof data.changeGiven === 'number' && data.changeGiven > 0
            ? `<div class="row bold"><span class="lbl">Change Given:</span><span class="val">${escapeHtml(formatMoney(data.changeGiven, currency))}</span></div>`
            : ''
        }
        ${
          data.transactionRef
            ? `<div class="sub-meta" style="margin-top:3px;">Ref: ${escapeHtml(data.transactionRef)}</div>`
            : ''
        }
      `
      : data.documentType === 'GUEST_CHECK'
      ? `
        <div style="margin-top:8px;">
          <div class="sig-line"></div>
          <div class="sig-label">Room Number / Company</div>
          <div class="sig-line"></div>
          <div class="sig-label">Guest Name &amp; Signature</div>
          <div class="center bold sub-meta" style="margin-top:8px;">*** NOT A PAYMENT RECEIPT ***</div>
        </div>
      `
      : '';

  const singleTicket = `
    <div class="ticket">
      <div class="center">
        <div class="brand upper">${escapeHtml(data.propertyName)}</div>
        ${data.propertyAddress ? `<div class="sub-meta">${escapeHtml(data.propertyAddress)}</div>` : ''}
        ${data.propertyPhone ? `<div class="sub-meta">Tel: ${escapeHtml(data.propertyPhone)}</div>` : ''}
        ${data.taxId ? `<div class="sub-meta">VAT / TIN: ${escapeHtml(data.taxId)}</div>` : ''}
        <div class="doc-badge upper">${escapeHtml(docTitle)}</div>
        ${data.documentType === 'REPRINT' ? `<div class="sub-meta bold" style="margin-top:2px;">*** DUPLICATE COPY ***</div>` : ''}
      </div>

      <hr class="hr-solid" />

      <div class="sub-meta">
        ${data.receiptNumber ? `<div class="row"><span class="lbl">Receipt #:</span><span class="val bold">${escapeHtml(data.receiptNumber)}</span></div>` : ''}
        ${data.billNumber ? `<div class="row"><span class="lbl">Bill #:</span><span class="val bold">${escapeHtml(data.billNumber)}</span></div>` : ''}
        ${data.orderNumber ? `<div class="row"><span class="lbl">Order #:</span><span class="val bold">${escapeHtml(data.orderNumber)}</span></div>` : ''}
        ${data.tableOrArea ? `<div class="row"><span class="lbl">Table / Area:</span><span class="val">${escapeHtml(data.tableOrArea)}</span></div>` : ''}
        ${data.customerName ? `<div class="row"><span class="lbl">Guest:</span><span class="val">${escapeHtml(data.customerName)}</span></div>` : ''}
        ${settings.showCashier && data.cashierName ? `<div class="row"><span class="lbl">Cashier:</span><span class="val">${escapeHtml(data.cashierName)}</span></div>` : ''}
        <div class="row"><span class="lbl">Date:</span><span class="val">${escapeHtml(formatDateTime(data.date))}</span></div>
      </div>

      <hr class="hr-dashed" />

      <div class="row bold sub-meta">
        <span class="lbl">QTY &amp; ITEM</span>
        <span class="val">AMOUNT</span>
      </div>

      <hr class="hr-dashed" />

      ${itemsHtml}

      <hr class="hr-dashed" />

      <div class="row">
        <span class="lbl">Subtotal:</span>
        <span class="val">${escapeHtml(formatMoney(data.subtotal, currency))}</span>
      </div>
      ${
        data.discount && data.discount > 0
          ? `<div class="row"><span class="lbl">Discount:</span><span class="val">-${escapeHtml(formatMoney(data.discount, currency))}</span></div>`
          : ''
      }
      ${
        data.serviceCharge && data.serviceCharge > 0
          ? `<div class="row"><span class="lbl">Service Charge:</span><span class="val">${escapeHtml(formatMoney(data.serviceCharge, currency))}</span></div>`
          : ''
      }
      <div class="row">
        <span class="lbl">${typeof data.taxRate === 'number' ? `VAT (${escapeHtml(data.taxRate)}%):` : 'Tax / VAT:'}</span>
        <span class="val">${escapeHtml(formatMoney(data.taxAmount, currency))}</span>
      </div>

      <hr class="hr-solid" />

      <div class="row total-row">
        <span class="lbl">${data.documentType === 'GUEST_CHECK' ? 'TOTAL DUE:' : 'TOTAL PAID:'}</span>
        <span class="val">${escapeHtml(formatMoney(data.total, currency))}</span>
      </div>

      <hr class="hr-solid" />

      ${settlementHtml}

      <hr class="hr-dashed" />

      <div class="footer">
        <div class="bold">${escapeHtml(data.footerMessage || settings.footerMessage || 'Thank you for dining with us!')}</div>
        <div style="margin-top:2px;">Powered by Hotelia POS</div>
      </div>
    </div>
  `;

  const copies = Math.max(1, Math.min(5, settings.copies || 1));
  const repeated = Array.from({ length: copies })
    .map((_, idx) => (idx < copies - 1 ? `${singleTicket}<div class="page-break"></div>` : singleTicket))
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(data.receiptNumber || data.billNumber || data.orderNumber || 'Receipt')}</title>
  <style>${getBaseThermalCss(settings.paperWidth)}</style>
</head>
<body>${repeated}</body>
</html>`;
}

export function buildThermalKotHtml(
  data: ThermalKotData,
  settings: PrinterSettings,
): string {
  const itemsHtml = data.items
    .map(
      (item) => `
      <div class="item-block">
        <div class="kot-item">${escapeHtml(item.quantity)}x &nbsp;${escapeHtml(item.name)}</div>
        ${item.notes ? `<div class="kot-note">NOTE: ${escapeHtml(item.notes)}</div>` : ''}
      </div>
    `,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>KOT ${escapeHtml(data.kotNumber)}</title>
  <style>${getBaseThermalCss(settings.paperWidth)}</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <div class="kot-header">KITCHEN ORDER TICKET</div>
      <div class="bold" style="font-size:14px; margin-top:2px;">${escapeHtml(data.kotNumber)}</div>
      ${data.isReprint ? `<div class="bold sub-meta">*** REPRINT ***</div>` : ''}
    </div>

    <div class="kot-table-box">${escapeHtml(data.tableOrArea)}</div>

    <div class="sub-meta">
      ${data.orderNumber ? `<div class="row"><span class="lbl">Order #:</span><span class="val bold">${escapeHtml(data.orderNumber)}</span></div>` : ''}
      ${data.orderType ? `<div class="row"><span class="lbl">Service:</span><span class="val bold">${escapeHtml(data.orderType)}</span></div>` : ''}
      ${data.waiterOrCashier ? `<div class="row"><span class="lbl">Server:</span><span class="val">${escapeHtml(data.waiterOrCashier)}</span></div>` : ''}
      <div class="row"><span class="lbl">Time:</span><span class="val bold">${escapeHtml(formatDateTime(data.createdAt))}</span></div>
    </div>

    <hr class="hr-solid" />
    <div class="bold sub-meta">QTY &nbsp; ITEM TO PREPARE</div>
    <hr class="hr-dashed" />

    ${itemsHtml}

    ${
      data.orderNotes
        ? `
      <hr class="hr-dashed" />
      <div class="kot-note" style="margin-left:0;">ORDER NOTE: ${escapeHtml(data.orderNotes)}</div>
    `
        : ''
    }

    <hr class="hr-solid" />
    <div class="footer">
      <div>Printed: ${escapeHtml(formatDateTime())}</div>
    </div>
  </div>
</body>
</html>`;
}

export function buildThermalTestHtml(
  propertyName: string,
  settings: PrinterSettings,
): string {
  const cols = settings.paperWidth === '58mm' ? 32 : 48;
  const ruler = '1234567890'.repeat(Math.ceil(cols / 10)).slice(0, cols);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Thermal Printer Test</title>
  <style>${getBaseThermalCss(settings.paperWidth)}</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <div class="brand upper">${escapeHtml(propertyName)}</div>
      <div class="doc-badge">THERMAL ALIGNMENT TEST</div>
    </div>
    <hr class="hr-solid" />
    <div class="sub-meta">
      <div class="row"><span class="lbl">Paper Width:</span><span class="val bold">${escapeHtml(settings.paperWidth)}</span></div>
      <div class="row"><span class="lbl">Mode:</span><span class="val bold">${escapeHtml(settings.mode)}</span></div>
      <div class="row"><span class="lbl">Auto Cut:</span><span class="val">${settings.autoCut ? 'ON' : 'OFF'}</span></div>
      <div class="row"><span class="lbl">Date:</span><span class="val">${escapeHtml(formatDateTime())}</span></div>
    </div>
    <hr class="hr-dashed" />
    <div class="sub-meta bold">Width Ruler (${cols} cols):</div>
    <div class="sub-meta" style="letter-spacing:0; word-break:break-all;">${escapeHtml(ruler)}</div>
    <hr class="hr-dashed" />
    <div class="row"><span class="lbl">1x Sample Pasta</span><span class="val">Rs. 1,400.00</span></div>
    <div class="row"><span class="lbl">2x Iced Latte</span><span class="val">Rs. 1,200.00</span></div>
    <hr class="hr-solid" />
    <div class="row total-row"><span class="lbl">TEST TOTAL:</span><span class="val">Rs. 2,600.00</span></div>
    <hr class="hr-dashed" />
    <div class="footer bold">Thermal Print Engine OK — Hotelia POS</div>
  </div>
</body>
</html>`;
}
