import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Maximize2, Minimize2 } from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import type {
  CompanionArrowLink,
  PdfShapeAnnotation,
  PdfTextBoxAnnotation,
} from '../../types/tools';
import { exportEditedPdfWithCompanionBytes } from '../../utils/pdfCore';
import { loadPdfDocument } from '../../utils/pdfJsHelper';
import {
  parseCompanionHtmlToBlocks,
  stripHtmlToText,
} from '../../utils/companionHtmlParser';

interface CompanionExportPreviewProps {
  pdfBytes: Uint8Array;
  companionWidthPt: number;
  pdfPageWidthPt: number;
  companionPagesHtml: string[];
  companionLineHeight: number;
  annotations: PdfTextBoxAnnotation[];
  shapes: PdfShapeAnnotation[];
  arrows: CompanionArrowLink[];
}

export const CompanionExportPreview: React.FC<CompanionExportPreviewProps> = ({
  pdfBytes,
  companionWidthPt,
  pdfPageWidthPt,
  companionPagesHtml,
  companionLineHeight,
  annotations,
  shapes,
  arrows,
}) => {
  const [previewImgUrl, setPreviewImgUrl] = useState<string | null>(null);
  const [renderedSizePt, setRenderedSizePt] = useState<{ w: number; h: number } | null>(null);
  const [isRendering, setIsRendering] = useState<boolean>(true);
  const [expanded, setExpanded] = useState<boolean>(false);

  // Cache der extrahierten Einzelseite, damit der Slider auch bei großen PDFs sofort reagiert
  const singlePageCacheRef = useRef<{
    sourceBytes: Uint8Array;
    pageIndex: number;
    singlePageBytes: Uint8Array;
  } | null>(null);

  const previewPageIndex = useMemo(() => {
    const firstTextIdx = companionPagesHtml.findIndex((h) => stripHtmlToText(h).length > 0);
    if (firstTextIdx >= 0) return firstTextIdx;
    if (arrows.length > 0) return arrows[0].target.pageIndex;
    return 0;
  }, [companionPagesHtml, arrows]);

  useEffect(() => {
    let cancelled = false;
    setIsRendering(true);

    const timer = window.setTimeout(async () => {
      try {
        // 1. Zielseite als Mini-PDF cachen (nur 1 Seite statt komplettes Dokument)
        let singlePageBytes: Uint8Array;
        const cached = singlePageCacheRef.current;
        if (cached && cached.sourceBytes === pdfBytes && cached.pageIndex === previewPageIndex) {
          singlePageBytes = cached.singlePageBytes;
        } else {
          const srcDoc = await PDFDocument.load(pdfBytes);
          const safeIdx = Math.max(0, Math.min(srcDoc.getPageCount() - 1, previewPageIndex));
          const onePageDoc = await PDFDocument.create();
          const [copied] = await onePageDoc.copyPages(srcDoc, [safeIdx]);
          onePageDoc.addPage(copied);
          singlePageBytes = await onePageDoc.save();
          singlePageCacheRef.current = {
            sourceBytes: pdfBytes,
            pageIndex: previewPageIndex,
            singlePageBytes,
          };
        }

        if (cancelled) return;

        // 2. Echte Export-Seite mit exakten Schriftgrößen, Rändern, Formen & Pfeilen generieren
        const pageAnnots = annotations
          .filter((a) => a.pageIndex === previewPageIndex)
          .map((a) => ({ ...a, pageIndex: 0 }));
        const pageShapes = shapes
          .filter((s) => s.pageIndex === previewPageIndex)
          .map((s) => ({ ...s, pageIndex: 0 }));
        const pageArrows = arrows
          .filter((ar) => ar.target.pageIndex === previewPageIndex)
          .map((ar) => ({
            ...ar,
            target: { ...ar.target, pageIndex: 0 },
          }));
        const pageBlocks = parseCompanionHtmlToBlocks(companionPagesHtml[previewPageIndex] || '');

        const exportedPdfBytes = await exportEditedPdfWithCompanionBytes(
          singlePageBytes,
          pageAnnots,
          [pageBlocks],
          pageArrows,
          companionLineHeight,
          pageShapes,
          companionWidthPt
        );

        if (cancelled) return;

        // 3. Generierte PDF-Seite lokal als echtes Vorschaubild rendern
        const previewDoc = await loadPdfDocument(exportedPdfBytes);
        try {
          if (cancelled) return;
          const page = await previewDoc.getPage(1);
          const baseVp = page.getViewport({ scale: 1 });
          const targetPxWidth = expanded ? 1200 : 880;
          const scale = Math.min(2.2, Math.max(0.5, targetPxWidth / Math.max(1, baseVp.width)));
          const vp = page.getViewport({ scale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(vp.width));
          canvas.height = Math.max(1, Math.round(vp.height));
          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

          if (!cancelled) {
            setPreviewImgUrl(canvas.toDataURL('image/png'));
            setRenderedSizePt({ w: Math.round(baseVp.width), h: Math.round(baseVp.height) });
          }
        } finally {
          await previewDoc.cleanup();
        }
      } catch {
        // Ignoriere abgebrochene Zwischen-Renders
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    pdfBytes,
    previewPageIndex,
    companionWidthPt,
    companionPagesHtml,
    companionLineHeight,
    annotations,
    shapes,
    arrows,
    expanded,
  ]);

  const widthRatioPct = Math.round((companionWidthPt / Math.max(1, pdfPageWidthPt)) * 100);
  const isMatched = Math.abs(companionWidthPt - Math.round(pdfPageWidthPt)) <= 2;

  return (
    <div className="rounded-lg border border-blue-200/90 bg-white/95 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-slate-800">
            Echte Export-Vorschau (Seite {previewPageIndex + 1})
          </span>
          {isRendering && (
            <Loader2 className="h-3 w-3 animate-spin text-blue-600" aria-label="Vorschau wird erzeugt" />
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono tabular-nums text-[10px] text-slate-500">
            {Math.round(companionWidthPt)} pt : {Math.round(pdfPageWidthPt)} pt ({widthRatioPct} %
            {isMatched ? ' · bündig' : ''})
            {renderedSizePt ? ` · Gesamt ${renderedSizePt.w}×${renderedSizePt.h} pt` : ''}
          </span>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100"
            title={expanded ? 'Vorschau verkleinern' : 'Vorschau vergrößern'}
          >
            {expanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            <span>{expanded ? 'Kleiner' : 'Größer'}</span>
          </button>
        </div>
      </div>

      <div
        className={`relative flex items-center justify-center overflow-auto rounded-md border border-slate-200 bg-slate-100 p-2 transition-all ${
          expanded ? 'max-h-[420px]' : 'max-h-[240px]'
        }`}
      >
        {previewImgUrl ? (
          <img
            src={previewImgUrl}
            alt={`Vorschau der exportierten Seite ${previewPageIndex + 1}`}
            className={`max-w-full w-auto rounded-xs border border-slate-300 shadow-xs transition-opacity duration-150 ${
              expanded ? 'max-h-[395px]' : 'max-h-[215px]'
            } ${isRendering ? 'opacity-75' : 'opacity-100'}`}
          />
        ) : (
          <div className="flex h-36 items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>Erzeuge Vorschau-Bild…</span>
          </div>
        )}
      </div>
    </div>
  );
};
