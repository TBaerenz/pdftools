import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PDFDocument } from 'pdf-lib';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Move,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelTop,
  Pin,
  X,
} from 'lucide-react';
import type { PdfNotesReaderTheme } from '../../types/tools';
import {
  cancelCanvasRender,
  isRenderingCancelledError,
  renderPageToCanvas,
} from '../../utils/pdfJsHelper';
import { READER_THEMES } from './constants';
import { findPageIndexByLabel, formatPageLabel } from './pageLabels';

export type PinnedDockPosition = 'top' | 'bottom' | 'left' | 'right' | 'floating';

const DOCK_OPTIONS: {
  id: PinnedDockPosition;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'top', title: 'Oben andocken', icon: PanelTop },
  { id: 'bottom', title: 'Unten andocken', icon: PanelBottom },
  { id: 'left', title: 'Links andocken', icon: PanelLeft },
  { id: 'right', title: 'Rechts andocken', icon: PanelRight },
  { id: 'floating', title: 'Frei verschiebbar (schwebend)', icon: Move },
];

interface NotesPinnedSplitPaneProps {
  pdfDoc: PDFDocumentProxy;
  pdfBytes?: Uint8Array | null;
  pinnedPageIndex: number;
  pageLabels?: string[];
  onPinnedPageChange: (pageIndex: number) => void;
  scale: number;
  theme: PdfNotesReaderTheme;
  dockPosition: PinnedDockPosition;
  onDockPositionChange: (pos: PinnedDockPosition) => void;
  onFloatingDragStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onNotify?: (msg: string) => void;
  onUnpin: () => void;
}

export const NotesPinnedSplitPane: React.FC<NotesPinnedSplitPaneProps> = ({
  pdfDoc,
  pdfBytes,
  pinnedPageIndex,
  pageLabels,
  onPinnedPageChange,
  scale,
  theme,
  dockPosition,
  onDockPositionChange,
  onFloatingDragStart,
  onNotify,
  onUnpin,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [singlePagePdfUrl, setSinglePagePdfUrl] = useState<string | null>(null);
  const [preparingTabPdf, setPreparingTabPdf] = useState(false);
  const currentTabUrlRef = useRef<string | null>(null);
  const openedInTabRef = useRef(false);

  const currentLabel = formatPageLabel(pinnedPageIndex, pageLabels);
  const [pageInput, setPageInput] = useState(currentLabel);
  const themeMeta = READER_THEMES[theme];

  useEffect(() => {
    setPageInput(currentLabel);
  }, [currentLabel]);

  // Lokale Einzelseiten-PDF als Blob-URL vorab erzeugen, damit der native <a target="_blank">-Link
  // die angeheftete Seite ohne window.open und ohne Server-Upload in einen neuen Tab verschieben kann.
  useEffect(() => {
    if (!pdfBytes || pdfBytes.byteLength === 0) {
      setSinglePagePdfUrl(null);
      return;
    }
    let cancelled = false;
    setPreparingTabPdf(true);

    (async () => {
      try {
        const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
        if (pinnedPageIndex < 0 || pinnedPageIndex >= srcDoc.getPageCount()) {
          if (!cancelled) setSinglePagePdfUrl(null);
          return;
        }
        const outDoc = await PDFDocument.create();
        const [copiedPage] = await outDoc.copyPages(srcDoc, [pinnedPageIndex]);
        outDoc.addPage(copiedPage);
        const singleBytes = await outDoc.save();
        if (cancelled) return;

        const copy = new Uint8Array(singleBytes.byteLength);
        copy.set(singleBytes);
        const blob = new Blob([copy.buffer], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);

        const prevUrl = currentTabUrlRef.current;
        if (prevUrl && prevUrl !== url) {
          window.setTimeout(() => URL.revokeObjectURL(prevUrl), 60_000);
        }
        currentTabUrlRef.current = url;
        openedInTabRef.current = false;
        setSinglePagePdfUrl(url);
      } catch (err) {
        console.warn('[PDF Notes Split] Einzelseite für neuen Tab konnte nicht erstellt werden:', err);
        if (!cancelled) setSinglePagePdfUrl(null);
      } finally {
        if (!cancelled) setPreparingTabPdf(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfBytes, pinnedPageIndex]);

  useEffect(() => {
    return () => {
      const url = currentTabUrlRef.current;
      if (url) {
        const delay = openedInTabRef.current ? 60_000 : 1_000;
        window.setTimeout(() => URL.revokeObjectURL(url), delay);
      }
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    setRendering(true);
    setRenderError(null);
    renderPageToCanvas(pdfDoc, pinnedPageIndex + 1, canvas, scale, () => cancelled)
      .catch((err) => {
        if (cancelled || isRenderingCancelledError(err)) return;
        console.warn(`[PDF Notes Split] Seite ${pinnedPageIndex + 1} fehlgeschlagen:`, err);
        setRenderError('Seite konnte nicht dargestellt werden.');
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
      cancelCanvasRender(canvas);
    };
  }, [pdfDoc, pinnedPageIndex, scale]);

  const handleSubmitPage = (e: React.FormEvent) => {
    e.preventDefault();
    const targetIdx = findPageIndexByLabel(pageInput, pageLabels, pdfDoc.numPages);
    if (targetIdx === null) {
      setPageInput(currentLabel);
      return;
    }
    onPinnedPageChange(targetIdx);
  };

  const borderClass =
    dockPosition === 'top'
      ? 'border-b border-slate-300'
      : dockPosition === 'bottom'
      ? 'border-t border-slate-300'
      : dockPosition === 'left'
      ? 'border-r border-slate-300'
      : dockPosition === 'right'
      ? 'border-l border-slate-300'
      : 'rounded-xl border border-slate-300 shadow-2xl overflow-hidden';

  return (
    <div className={`flex h-full min-h-0 flex-col ${borderClass} ${themeMeta.containerBg}`}>
      <div
        onPointerDown={dockPosition === 'floating' ? onFloatingDragStart : undefined}
        className={`flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 bg-blue-50/90 px-2.5 py-1 text-[11px] shrink-0 ${
          dockPosition === 'floating' ? 'cursor-move select-none' : ''
        }`}
        title={
          dockPosition === 'floating'
            ? 'Hier ziehen, um die angeheftete Ansicht frei zu verschieben'
            : undefined
        }
      >
        <div className="flex items-center gap-1.5 font-semibold text-blue-900 min-w-0">
          <Pin className="h-3.5 w-3.5 text-blue-700 shrink-0" />
          <span className="truncate">
            {dockPosition === 'floating' ? 'Schwebend' : 'Angeheftet'}
          </span>
        </div>

        <div
          className="flex flex-wrap items-center gap-1 shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Positions-Umschalter innerhalb des Tabs */}
          <div
            className="inline-flex items-center rounded border border-blue-200 bg-white p-0.5"
            role="group"
            aria-label="Position der angehefteten Ansicht"
          >
            {DOCK_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = dockPosition === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onDockPositionChange(opt.id)}
                  title={opt.title}
                  aria-label={opt.title}
                  className={`rounded p-0.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:bg-blue-50 hover:text-blue-800'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmitPage} className="inline-flex items-center gap-0.5">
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
              inputMode="text"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              aria-label="Angeheftete Seitenzahl"
              className="w-9 rounded border border-blue-200 bg-white px-1 py-0.5 text-center font-mono text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
            />
            <span className="font-mono text-[10px] text-slate-600">/{pdfDoc.numPages}</span>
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

          {/* In neuen Tab verschieben (100 % lokaler Blob-Link, kein window.open) */}
          {singlePagePdfUrl ? (
            <a
              href={singlePagePdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                openedInTabRef.current = true;
                window.setTimeout(() => {
                  onNotify?.(`Seite ${currentLabel} in neuem Tab geöffnet`);
                  onUnpin();
                }, 80);
              }}
              className="inline-flex items-center gap-0.5 rounded border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 hover:bg-blue-100"
              title="Angeheftete Seite in einen neuen Tab verschieben"
            >
              <ExternalLink className="h-3 w-3" />
              <span className="hidden sm:inline">Tab</span>
            </a>
          ) : (
            <span
              className="inline-flex items-center gap-0.5 rounded border border-blue-200 bg-white/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-400"
              title={
                preparingTabPdf
                  ? 'Seite wird für neuen Tab vorbereitet…'
                  : 'Kein PDF-Datenpuffer verfügbar'
              }
            >
              {preparingTabPdf ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <ExternalLink className="h-3 w-3" />
              )}
              <span className="hidden sm:inline">Tab</span>
            </span>
          )}

          <button
            type="button"
            onClick={onUnpin}
            className="inline-flex items-center gap-0.5 rounded border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 cursor-pointer"
            title="Split-Ansicht lösen"
          >
            <X className="h-3 w-3" />
            <span className="hidden sm:inline">Lösen</span>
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
          {renderError && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/95 p-3 text-center text-xs font-medium text-slate-600">
              {renderError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
