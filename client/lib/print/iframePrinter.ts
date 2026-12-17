/**
 * Isolated Hidden-Iframe Print Engine.
 * Never calls window.print() on the main Next.js dashboard window, so sidebars,
 * toasts, search inputs, modal overlays, and background cards NEVER leak into print.
 */

export function printIsolatedHtml(fullHtml: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('Printing is only available in the browser.'));
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      setTimeout(() => {
        try {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        } catch {
          // Ignore removal errors
        }
      }, 300);
    };

    document.body.appendChild(iframe);

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    const frameWin = iframe.contentWindow;

    if (!frameDoc || !frameWin) {
      cleanup();
      reject(new Error('Failed to initialize isolated print frame.'));
      return;
    }

    let printed = false;
    const triggerPrint = async () => {
      if (printed) return;
      printed = true;
      try {
        // Wait briefly for web fonts (if any) without blocking offline printers
        const fontsReady = (frameDoc as any).fonts?.ready;
        if (fontsReady) {
          await Promise.race([
            fontsReady,
            new Promise((r) => setTimeout(r, 600)),
          ]);
        }
      } catch {
        // Ignore font wait failures
      }

      // Give layout engine one paint tick before triggering native print dialog
      setTimeout(() => {
        try {
          frameWin.addEventListener(
            'afterprint',
            () => {
              cleanup();
              resolve();
            },
            { once: true },
          );
          frameWin.focus();
          frameWin.print();

          // Fallback cleanup if browser does not fire afterprint
          setTimeout(() => {
            cleanup();
            resolve();
          }, 15000);
        } catch (err) {
          cleanup();
          reject(err);
        }
      }, 80);
    };

    iframe.onload = () => {
      void triggerPrint();
    };

    frameDoc.open();
    frameDoc.write(fullHtml);
    frameDoc.close();

    // Safety fallback in case onload already fired synchronously on document.close()
    setTimeout(() => {
      void triggerPrint();
    }, 350);
  });
}

/**
 * Collects active stylesheets from the main document so A4 DOM prints
 * preserve Tailwind utility classes inside the isolated iframe.
 */
export function collectParentStylesHtml(): string {
  if (typeof document === 'undefined') return '';
  const parts: string[] = [];
  const nodes = document.querySelectorAll('link[rel="stylesheet"], style');
  nodes.forEach((node) => {
    if (node.tagName === 'LINK') {
      const href = (node as HTMLLinkElement).href;
      if (href) {
        parts.push(`<link rel="stylesheet" href="${href}" />`);
      }
    } else if (node.tagName === 'STYLE') {
      parts.push(`<style>${node.textContent || ''}</style>`);
    }
  });
  return parts.join('\n');
}
