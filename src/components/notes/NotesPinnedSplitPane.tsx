import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, Loader2, Pin, X } from 'lucide-react';
import type { PdfNotesReaderTheme } from '../../types/tools';
import { renderPageToCanvas } from '../../utils/pdfJsHelper';
import { READER_THEMES } from './constants';

interface NotesPinnedSplitPaneProps {
  pdfDoc: PDFDocumentProxy;
  pinnedPageIndex: number;
  onPinnedPageChange: (pageIndex: number) => void;
  scale: number;
  theme: PdfNotesReaderTheme;
  onUnpin: () => void;
}

export const NotesPinnedSplitPane: React.FC<NotesPinnedSplitPaneProps> = ({
  pdfDoc,
  pinnedPageIndex,
  onPinnedPageChange,
  scale,
  theme,
  onUnpin,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(false);
  const [pageInput, setPageInput] = useState(String(pinnedPageIndex + 1));
  const themeMeta = READER_THEMES[theme];

  useEffect(() => {
    setPageInput(String(pinnedPageIndex + 1));
  }, [pinnedPageIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    setRendering(true);
    renderPageToCanvas(pdfDoc, pinnedPageIndex + 1, canvas, scale)
      .catch(() => {
        // Dokument bereits geschlossen
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pinnedPageIndex, scale]);

  const handleSubmitPage = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(pageInput, 10);
    if (!Number.isFinite(num)) {
      setPageInput(String(pinnedPageIndex + 1));
      return;
    }
    onPinnedPageChange(Math.max(0, Math.min(pdfDoc.numPages - 1, num - 1)));
  };

  return (
    <div className={`flex h-full min-h-0 flex-col border-b border-slate-300 ${themeMeta.containerBg}`}>
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-blue-50/90 px-3 py-1 text-[11px] shrink-0">
        <div className="flex items-center gap-1.5 font-semibold text-blue-900 min-w-0">
          <Pin className="h-3.5 w-3.5 text-blue-700 shrink-0" />
          <span className="truncate">Angeheftete Ansicht</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <form onSubmit={handleSubmitPage} className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={pinnedPageIndex <= 0}
              onClick={() => onPinnedPageChange(pinnedPageIndex - 1)}
              className="rounded border border-blue-200 bg-white p-0.5 text-slate-600 hover:bg-blue-100 disabled:opacity-35"
              title="Vorherige angeheftete Seite"
            >
              <ChevronLeft className="h-3 w-3" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              aria-label="Angeheftete Seitenzahl"
              className="w-10 rounded border border-blue-200 bg-white px-1 py-0.5 text-center font-mono text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
            />
            <span className="font-mono text-[10px] text-slate-600">/ {pdfDoc.numPages}</span>
            <button
              type="button"
              disabled={pinnedPageIndex >= pdfDoc.numPages - 1}
              onClick={() => onPinnedPageChange(pinnedPageIndex + 1)}
              className="rounded border border-blue-200 bg-white p-0.5 text-slate-600 hover:bg-blue-100 disabled:opacity-35"
              title="Nächste angeheftete Seite"
            >
              <ChevronRight className="h-3 w-3" />
            </button>
          </form>

          <button
            type="button"
            onClick={onUnpin}
            className="ml-1 inline-flex items-center gap-0.5 rounded border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700"
            title="Split-Ansicht lösen"
          >
            <X className="h-3 w-3" />
            <span>Lösen</span>
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 overflow-auto p-3">
        <div
          className={`relative mx-auto w-fit rounded-md border overflow-hidden ${themeMeta.pageFrameClass}`}
        >
          <canvas
            ref={canvasRef}
            className="block"
            style={{ filter: themeMeta.canvasFilter }}
          />
          {rendering && (
            <div className="pointer-events-none absolute top-2 right-2 rounded-md bg-white/85 p-1 shadow-xs">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
