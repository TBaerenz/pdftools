import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { loadPdfDocument, renderPageToCanvas } from '../../utils/pdfJsHelper';

interface PageNumbersPreviewBoxProps {
  pdfBytes: Uint8Array;
  pageCount: number;
  position: 'bottom-center' | 'bottom-right' | 'top-center';
  format: 'number' | 'of';
  startAt: number;
  fontSize: number;
}

export const PageNumbersPreviewBox: React.FC<PageNumbersPreviewBoxProps> = ({
  pdfBytes,
  pageCount,
  position,
  format,
  startAt,
  fontSize,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [previewPage, setPreviewPage] = useState(1);
  const [pageSizePt, setPageSizePt] = useState({ widthPt: 595, heightPt: 842 });
  const [renderScale, setRenderScale] = useState(0.64);

  useEffect(() => {
    setPreviewPage(1);
  }, [pdfBytes]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const doc = await loadPdfDocument(pdfBytes);
        if (cancelled) return;
        const safePage = Math.max(1, Math.min(previewPage, doc.numPages));
        const page = await doc.getPage(safePage);
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(0.75, 380 / Math.max(1, baseViewport.width));

        if (!canvasRef.current) return;
        const size = await renderPageToCanvas(doc, safePage, canvasRef.current, scale);
        if (!cancelled) {
          setPageSizePt(size);
          setRenderScale(scale);
        }
      } catch {
        // Vorschau-Fehler still abfangen
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfBytes, previewPage]);

  const safeStartAt = Number.isFinite(startAt) && startAt >= 1 ? Math.floor(startAt) : 1;
  const safeFontSize = Number.isFinite(fontSize) && fontSize >= 6 ? fontSize : 11;
  const currentNum = previewPage - 1 + safeStartAt;
  const totalDisplayed = pageCount + safeStartAt - 1;
  const label =
    format === 'of' ? `Seite ${currentNum} von ${totalDisplayed}` : `${currentNum}`;

  const previewFontPx = Math.max(6, safeFontSize * renderScale);

  const overlayStyle: React.CSSProperties = {
    fontSize: `${previewFontPx}px`,
    lineHeight: 1,
    fontFamily: 'Helvetica, Arial, sans-serif',
    color: '#263347',
  };

  if (position === 'bottom-center') {
    overlayStyle.left = '50%';
    overlayStyle.transform = 'translateX(-50%)';
    overlayStyle.bottom = `${Math.max(4, 24 * renderScale)}px`;
  } else if (position === 'bottom-right') {
    overlayStyle.right = `${Math.max(6, 28 * renderScale)}px`;
    overlayStyle.bottom = `${Math.max(4, 24 * renderScale)}px`;
  } else {
    overlayStyle.left = '50%';
    overlayStyle.transform = 'translateX(-50%)';
    overlayStyle.top = `${Math.max(4, (32 - safeFontSize * 0.85) * renderScale)}px`;
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-100 p-4 flex flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 text-xs text-slate-600">
        <span className="font-medium">Live-Vorschau</span>
        {pageCount > 1 ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={previewPage <= 1}
              onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
              className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              aria-label="Vorherige Vorschau-Seite"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono tabular-nums px-1.5">
              Seite {previewPage} / {pageCount}
            </span>
            <button
              type="button"
              disabled={previewPage >= pageCount}
              onClick={() => setPreviewPage((p) => Math.min(pageCount, p + 1))}
              className="rounded border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              aria-label="Nächste Vorschau-Seite"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <span className="font-mono text-slate-500">
            {Math.round(pageSizePt.widthPt)} × {Math.round(pageSizePt.heightPt)} pt
          </span>
        )}
      </div>

      <div className="relative inline-block overflow-hidden rounded shadow-sm bg-white border border-slate-200">
        <canvas ref={canvasRef} className="block bg-white" />
        <div
          style={overlayStyle}
          className="pointer-events-none absolute whitespace-nowrap rounded-xs bg-blue-100/80 px-1 py-0.5 ring-1 ring-blue-500/50 font-normal"
        >
          {label}
        </div>
      </div>
    </div>
  );
};
