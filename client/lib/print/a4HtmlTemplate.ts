import { collectParentStylesHtml, printIsolatedHtml } from './iframePrinter';
import { A4DomPrintOptions } from './types';

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Prints a specific DOM element (such as a Guest Folio, PO, GRN, Payslip, or Report)
 * inside a clean, isolated A4 iframe with exact @page rules and zero background UI leakage.
 */
export async function printDomElementAsA4(
  element: HTMLElement | null,
  options: A4DomPrintOptions,
): Promise<void> {
  if (!element) {
    throw new Error('Printable document container was not found.');
  }

  const orientation = options.orientation || 'portrait';

  // Deep clone and sanitize interactive chrome that should never appear on paper
  const clone = element.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll(
      '.print\\:hidden, [data-print-hide="true"], button, select, input[type="search"], input[type="checkbox"]',
    )
    .forEach((node) => {
      // Keep checkboxes/inputs only if explicitly marked printable
      if (!(node as HTMLElement).hasAttribute('data-print-keep')) {
        node.remove();
      }
    });

  // Ensure elements marked `hidden print:block` or `hidden print:grid` become visible
  clone.querySelectorAll('[class*="print:"]').forEach((node) => {
    const el = node as HTMLElement;
    const cls = el.className;
    if (typeof cls === 'string') {
      if (cls.includes('print:grid')) {
        el.style.display = 'grid';
      } else if (cls.includes('print:flex')) {
        el.style.display = 'flex';
      } else if (cls.includes('print:block')) {
        el.style.display = 'block';
      }
    }
  });

  // Remove scroll clipping so long modals print completely across pages
  clone.querySelectorAll('[class*="overflow-"], [class*="max-h-"]').forEach((node) => {
    const el = node as HTMLElement;
    el.style.overflow = 'visible';
    el.style.maxHeight = 'none';
  });

  const parentStyles = collectParentStylesHtml();
  const generatedAt = new Date().toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const headerHtml = options.showHeader
    ? `
      <div class="hotelia-a4-masthead">
        <div>
          ${options.propertyName ? `<div class="hotelia-a4-prop">${escapeHtml(options.propertyName)}</div>` : ''}
          <div class="hotelia-a4-title">${escapeHtml(options.title)}</div>
          ${options.subtitle ? `<div class="hotelia-a4-sub">${escapeHtml(options.subtitle)}</div>` : ''}
          ${options.propertyMeta ? `<div class="hotelia-a4-meta">${escapeHtml(options.propertyMeta)}</div>` : ''}
        </div>
        <div class="hotelia-a4-stamp">
          <div>Printed</div>
          <strong>${escapeHtml(generatedAt)}</strong>
        </div>
      </div>
    `
    : '';

  const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.title)}</title>
  ${parentStyles}
  <style>
    @page {
      size: A4 ${orientation};
      margin: 10mm 12mm;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #0f172a !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      height: auto !important;
      min-height: 0 !important;
    }
    .hotelia-a4-root {
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
    }
    .hotelia-a4-root > * {
      box-shadow: none !important;
      border-radius: 8px !important;
      max-width: 100% !important;
      max-height: none !important;
      overflow: visible !important;
    }
    .hotelia-a4-masthead {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 10px;
      margin-bottom: 14px;
      border-bottom: 2px solid #0f172a;
    }
    .hotelia-a4-prop {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #059669;
    }
    .hotelia-a4-title {
      font-size: 18px;
      font-weight: 800;
      color: #0f172a;
      margin-top: 2px;
    }
    .hotelia-a4-sub, .hotelia-a4-meta {
      font-size: 11px;
      color: #475569;
      margin-top: 2px;
    }
    .hotelia-a4-stamp {
      text-align: right;
      font-size: 10px;
      color: #64748b;
      white-space: nowrap;
    }
    .hotelia-a4-stamp strong {
      display: block;
      color: #0f172a;
      font-size: 11px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    thead {
      display: table-header-group;
    }
    tfoot {
      display: table-footer-group;
    }
    tr, .avoid-break {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    ${options.extraCss || ''}
  </style>
</head>
<body>
  <div class="hotelia-a4-root">
    ${headerHtml}
    ${clone.outerHTML}
  </div>
</body>
</html>`;

  await printIsolatedHtml(fullHtml);
}
