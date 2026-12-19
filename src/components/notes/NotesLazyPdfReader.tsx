import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { PDFDocumentProxy, TextLayer } from 'pdfjs-dist';
import {
  ArrowLeft,
  Camera,
  Loader2,
  MessageSquareQuote,
  NotebookPen,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PdfNotesHighlight,
  PdfNotesReaderTheme,
  PdfNotesRect,
  PdfNotesSemanticColorId,
  PdfNotesSnapshot,
} from '../../types/tools';
import {
  cancelCanvasRender,
  isRenderingCancelledError,
  renderPageToCanvas,
  renderTextLayerToContainer,
} from '../../utils/pdfJsHelper';
import {
  getSemanticColorPreset,
  READER_THEMES,
  SEMANTIC_COLOR_PRESETS,
} from './constants';
import { NotesPinnedSplitPane, type PinnedDockPosition } from './NotesPinnedSplitPane';
import {
  cropCanvasToDataUrl,
  normalizeSelectionRects,
  parseTagInput,
} from './selectionUtils';
import { formatPageLabel, formatPageRef } from './pageLabels';

export type PdfNotesInteractionMode = 'select' | 'snapshot';

interface SelectionDraft {
  pageIndex: number;
  text: string;
  rects: PdfNotesRect[];
  anchorTopPx: number;
  anchorLeftPx: number;
  colorId: PdfNotesSemanticColorId;
  comment: string;
  tagsInput: string;
}

interface LazyPdfPageProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number; // 1-basiert
  pageLabel?: string;
  scale: number;
  defaultWidthPt: number;
  defaultHeightPt: number;
  theme: PdfNotesReaderTheme;
  interactionMode: PdfNotesInteractionMode;
  pageHighlights: PdfNotesHighlight[];
  pageSnapshots: PdfNotesSnapshot[];
  pulsedHighlightId: string | null;
  scrollRootRef: React.RefObject<HTMLDivElement | null>;
  onPageMeasured?: (pageIndex: number, widthPt: number, heightPt: number) => void;
  onHighlightClick: (highlight: PdfNotesHighlight, clientX: number, clientY: number) => void;
  onSnapshotCreated: (snapshot: PdfNotesSnapshot) => void;
}

const LazyPdfPage: React.FC<LazyPdfPageProps> = ({
  pdfDoc,
  pageNumber,
  pageLabel,
  scale,
  defaultWidthPt,
  defaultHeightPt,
  theme,
  interactionMode,
  pageHighlights,
  pageSnapshots,
  pulsedHighlightId,
  scrollRootRef,
  onPageMeasured,
  onHighlightClick,
  onSnapshotCreated,
}) => {
  const pageIndex = pageNumber - 1;
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);

  const [shouldRender, setShouldRender] = useState(pageNumber <= 3);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderRetryNonce, setRenderRetryNonce] = useState(0);
  const [dimsPt, setDimsPt] = useState<{ w: number; h: number }>({
    w: defaultWidthPt,
    h: defaultHeightPt,
  });

  // Snapshot Drag State
  const [dragBox, setDragBox] = useState<PdfNotesRect | null>(null);
  const dragStartRef = useRef<{ xPct: number; yPct: number } | null>(null);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShouldRender(true);
          }
        }
      },
      {
        root: scrollRootRef.current || null,
        rootMargin: '800px 0px',
      }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollRootRef]);

  useEffect(() => {
    if (!shouldRender) return;
    let cancelled = false;
    let activeTextLayer: TextLayer | null = null;
    const canvas = canvasRef.current;
    const textLayerContainer = textLayerRef.current;
    if (!canvas) return;

    setRendering(true);
    setRenderError(null);
    const isCancelled = () => cancelled;

    const renderCanvasPromise = renderPageToCanvas(pdfDoc, pageNumber, canvas, scale, isCancelled)
      .then((res) => {
        if (cancelled) return;
        setDimsPt({ w: res.widthPt, h: res.heightPt });
        onPageMeasured?.(pageIndex, res.widthPt, res.heightPt);
      })
      .catch((err) => {
        if (cancelled || isRenderingCancelledError(err)) return;
        console.warn(`[PDF Notes] Seite ${pageNumber} konnte nicht gerendert werden:`, err);
        setRenderError('Diese Seite konnte lokal nicht vollständig dargestellt werden.');
      });

    const renderTextPromise = textLayerContainer
      ? renderTextLayerToContainer(pdfDoc, pageNumber, textLayerContainer, scale, isCancelled)
          .then((tl) => {
            if (!tl) return;
            if (cancelled) {
              tl.cancel();
            } else {
              activeTextLayer = tl;
            }
          })
          .catch((err) => {
            if (cancelled || isRenderingCancelledError(err)) return;
            // Kein Textlayer verfügbar (z. B. reiner Bild-Scan)
          })
      : Promise.resolve();

    Promise.all([renderCanvasPromise, renderTextPromise]).finally(() => {
      if (!cancelled) setRendering(false);
    });

    return () => {
      cancelled = true;
      cancelCanvasRender(canvas);
      activeTextLayer?.cancel();
    };
  }, [pdfDoc, pageNumber, pageIndex, scale, shouldRender, onPageMeasured, renderRetryNonce]);

  const handleSnapshotPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (interactionMode !== 'snapshot' || e.button !== 0) return;
    const el = wrapperRef.current;
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();

    const r = el.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const yPct = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    dragStartRef.current = { xPct, yPct };
    setDragBox({ xPercent: xPct, yPercent: yPct, widthPercent: 0, heightPercent: 0 });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleSnapshotPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !wrapperRef.current) return;
    const r = wrapperRef.current.getBoundingClientRect();
    const curX = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const curY = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    const x1 = Math.min(dragStartRef.current.xPct, curX);
    const y1 = Math.min(dragStartRef.current.yPct, curY);
    const x2 = Math.max(dragStartRef.current.xPct, curX);
    const y2 = Math.max(dragStartRef.current.yPct, curY);
    setDragBox({
      xPercent: x1,
      yPercent: y1,
      widthPercent: x2 - x1,
      heightPercent: y2 - y1,
    });
  };

  const handleSnapshotPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const finalBox = dragBox;
    dragStartRef.current = null;
    setDragBox(null);
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }

    if (!finalBox || finalBox.widthPercent < 0.02 || finalBox.heightPercent < 0.015) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const imageDataUrl = cropCanvasToDataUrl(canvas, finalBox);
    if (!imageDataUrl) return;

    onSnapshotCreated({
      id: `snap_${crypto.randomUUID().slice(0, 8)}`,
      pageIndex,
      rect: finalBox,
      imageDataUrl,
      caption: `Abbildung / Bereich (S. ${pageLabel || pageNumber})`,
      tags: ['snapshot'],
      createdAt: Date.now(),
    });
  };

  const themeMeta = READER_THEMES[theme];
  const displayW = Math.round(dimsPt.w * scale);
  const displayH = Math.round(dimsPt.h * scale);
  const isDark = theme === 'dark';

  return (
    <div
      ref={wrapperRef}
      data-notes-page={pageIndex}
      className={`relative mx-auto rounded-md border overflow-hidden transition-colors ${themeMeta.pageFrameClass}`}
      style={{ width: displayW, height: displayH }}
    >
      {shouldRender ? (
        <canvas
          ref={canvasRef}
          className="block"
          style={{ filter: themeMeta.canvasFilter }}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
          Seite {pageNumber}
        </div>
      )}

      {/* Persistente semantische Markierungs-Rechtecke */}
      <div className="pointer-events-none absolute inset-0 z-[1]">
        {pageHighlights.map((hl) => {
          const preset = getSemanticColorPreset(hl.colorId);
          const isPulsed = pulsedHighlightId === hl.id;
          return hl.rects.map((rect, idx) => (
            <button
              key={`${hl.id}_${idx}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onHighlightClick(hl, e.clientX, e.clientY);
              }}
              title={hl.comment ? `${hl.comment} (klicken zum Bearbeiten)` : 'Markierung bearbeiten'}
              aria-label={`Markierung auf Seite ${pageNumber} öffnen`}
              className={`pointer-events-auto absolute rounded-[2px] transition-opacity hover:brightness-95 cursor-pointer ${
                isPulsed ? 'notes-highlight-pulse ring-2 ring-blue-600' : ''
              }`}
              style={{
                left: `${rect.xPercent * 100}%`,
                top: `${rect.yPercent * 100}%`,
                width: `${rect.widthPercent * 100}%`,
                height: `${rect.heightPercent * 100}%`,
                backgroundColor: isDark ? preset.darkOverlayRgba : preset.overlayRgba,
                mixBlendMode: isDark ? 'screen' : 'multiply',
                borderBottom: isPulsed ? `2px solid ${preset.borderRgba}` : undefined,
              }}
            />
          ));
        })}

        {/* Dezent umrandete Snapshot-Bereiche */}
        {pageSnapshots.map((snap) => (
          <div
            key={snap.id}
            className="absolute rounded border border-dashed border-sky-500/70 bg-sky-400/5"
            style={{
              left: `${snap.rect.xPercent * 100}%`,
              top: `${snap.rect.yPercent * 100}%`,
              width: `${snap.rect.widthPercent * 100}%`,
              height: `${snap.rect.heightPercent * 100}%`,
            }}
          />
        ))}
      </div>

      {/* Spalten-bewusster TextLayer (nur im Auswahl-Modus interaktiv) */}
      {shouldRender && (
        <div
          ref={textLayerRef}
          onDragStart={(e) => e.preventDefault()}
          className={`pdf-notes-text-layer ${
            interactionMode === 'snapshot' ? 'pointer-events-none' : ''
          }`}
        />
      )}

      {renderError && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-white/95 p-4 text-center">
          <p className="text-xs font-medium text-slate-700">{renderError}</p>
          <button
            type="button"
            onClick={() => setRenderRetryNonce((n) => n + 1)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Seite erneut laden
          </button>
        </div>
      )}

      {/* Snapshot-Auswahl-Overlay */}
      {interactionMode === 'snapshot' && (
        <div
          onPointerDown={handleSnapshotPointerDown}
          onPointerMove={handleSnapshotPointerMove}
          onPointerUp={handleSnapshotPointerUp}
          className="absolute inset-0 z-10 cursor-crosshair bg-blue-500/[0.03] touch-none"
          title="Rechteck aufziehen, um Abbildung, Tabelle oder Formel als Snapshot zu erfassen"
        >
          {dragBox && (
            <div
              className="pointer-events-none absolute rounded border-2 border-blue-600 bg-blue-500/15 shadow-sm"
              style={{
                left: `${dragBox.xPercent * 100}%`,
                top: `${dragBox.yPercent * 100}%`,
                width: `${dragBox.widthPercent * 100}%`,
                height: `${dragBox.heightPercent * 100}%`,
              }}
            />
          )}
        </div>
      )}

      {rendering && (
        <div className="pointer-events-none absolute top-2 right-2 z-20 rounded-md bg-white/80 p-1 shadow-xs">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
        </div>
      )}

      <span
        className={`pointer-events-none absolute bottom-2 right-2 z-10 rounded border px-1.5 py-0.5 font-mono text-[10px] ${themeMeta.pageBadgeClass}`}
        title={pageLabel && pageLabel !== String(pageNumber) ? `Buchseite ${pageLabel} (PDF-Seite ${pageNumber})` : `Seite ${pageNumber}`}
      >
        {pageLabel || pageNumber}
      </span>
    </div>
  );
};

export interface NotesLazyPdfReaderHandle {
  jumpToPage: (pageIndex: number, recordReturn?: boolean, yPercent?: number) => void;
  jumpToHighlight: (highlight: PdfNotesHighlight) => void;
}

interface NotesLazyPdfReaderProps {
  pdfDoc: PDFDocumentProxy;
  pdfBytes?: Uint8Array | null;
  pageLabels?: string[];
  scale: number;
  theme: PdfNotesReaderTheme;
  interactionMode: PdfNotesInteractionMode;
  defaultColorId: PdfNotesSemanticColorId;
  customColorLabels?: Partial<Record<PdfNotesSemanticColorId, string>>;
  highlights: PdfNotesHighlight[];
  snapshots: PdfNotesSnapshot[];
  currentPageIndex: number;
  onCurrentPageChange: (pageIndex: number) => void;
  pinnedPageIndex: number | null;
  onPinnedPageChange: (pageIndex: number) => void;
  onUnpinSplit: () => void;
  onCreateHighlight: (highlight: PdfNotesHighlight, sendAsQuote: boolean) => void;
  onUpdateHighlight: (id: string, patch: Partial<PdfNotesHighlight>) => void;
  onDeleteHighlight: (id: string) => void;
  onQuoteHighlight: (highlight: PdfNotesHighlight) => void;
  onCreateSnapshot: (snapshot: PdfNotesSnapshot) => void;
  linkedHighlightIds?: ReadonlySet<string>;
  onJumpToNoteForHighlight?: (highlightId: string) => void;
  onScrollNotify?: () => void;
  onNotify?: (msg: string) => void;
}

export const NotesLazyPdfReader = React.forwardRef<
  NotesLazyPdfReaderHandle,
  NotesLazyPdfReaderProps
>(
  (
    {
      pdfDoc,
      pdfBytes,
      pageLabels,
      scale,
      theme,
      interactionMode,
      defaultColorId,
      customColorLabels,
      highlights,
      snapshots,
      currentPageIndex,
      onCurrentPageChange,
      pinnedPageIndex,
      onPinnedPageChange,
      onUnpinSplit,
      onCreateHighlight,
      onUpdateHighlight,
      onDeleteHighlight,
      onQuoteHighlight,
      onCreateSnapshot,
      linkedHighlightIds,
      onJumpToNoteForHighlight,
      onScrollNotify,
      onNotify,
    },
    ref
  ) => {
    const outerRef = useRef<HTMLDivElement | null>(null);
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const [baseSizePt, setBaseSizePt] = useState<{ w: number; h: number }>({ w: 595, h: 842 });
    const [returnPageIndex, setReturnPageIndex] = useState<number | null>(null);
    const [pulsedHighlightId, setPulsedHighlightId] = useState<string | null>(null);
    const [splitPercent, setSplitPercent] = useState(38);
    const [pinnedDockPosition, setPinnedDockPosition] = useState<PinnedDockPosition>('top');
    const [floatingPos, setFloatingPos] = useState<{ x: number; y: number }>({ x: 24, y: 24 });

    // Popover bei neuer Textauswahl
    const [selectionDraft, setSelectionDraft] = useState<SelectionDraft | null>(null);
    // Popover bei Klick auf bestehende Markierung
    const [activeHighlightPopover, setActiveHighlightPopover] = useState<{
      highlightId: string;
      top: number;
      left: number;
    } | null>(null);

    const currentPageRef = useRef<number>(currentPageIndex);
    useEffect(() => {
      currentPageRef.current = currentPageIndex;
    }, [currentPageIndex]);

    useEffect(() => {
      let active = true;
      pdfDoc
        .getPage(1)
        .then((page) => {
          if (!active) return;
          const vp = page.getViewport({ scale: 1 });
          setBaseSizePt({ w: vp.width, h: vp.height });
        })
        .catch(() => {
          // Fallback A4
        });
      return () => {
        active = false;
      };
    }, [pdfDoc]);

    // Schließt Popovers bei Escape
    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setSelectionDraft(null);
          setActiveHighlightPopover(null);
        }
      };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }, []);

    const scrollToPageInternal = useCallback(
      (targetIdx: number, yPercent?: number) => {
        const clamped = Math.max(0, Math.min(pdfDoc.numPages - 1, targetIdx));
        const el = scrollRef.current?.querySelector(
          `[data-notes-page="${clamped}"]`
        ) as HTMLElement | null;
        if (el && scrollRef.current) {
          if (typeof yPercent === 'number' && Number.isFinite(yPercent)) {
            const containerRect = scrollRef.current.getBoundingClientRect();
            const pageRect = el.getBoundingClientRect();
            const offsetInScroll =
              pageRect.top -
              containerRect.top +
              scrollRef.current.scrollTop +
              yPercent * pageRect.height -
              containerRect.height * 0.25;
            scrollRef.current.scrollTo({
              top: Math.max(0, offsetInScroll),
              behavior: 'smooth',
            });
          } else {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
        onCurrentPageChange(clamped);
      },
      [pdfDoc.numPages, onCurrentPageChange]
    );

    useImperativeHandle(ref, () => ({
      jumpToPage: (targetIdx: number, recordReturn = true, yPercent?: number) => {
        const clamped = Math.max(0, Math.min(pdfDoc.numPages - 1, targetIdx));
        if (recordReturn && clamped !== currentPageRef.current) {
          setReturnPageIndex(currentPageRef.current);
        }
        scrollToPageInternal(clamped, yPercent);
      },
      jumpToHighlight: (highlight: PdfNotesHighlight) => {
        if (highlight.pageIndex !== currentPageRef.current) {
          setReturnPageIndex(currentPageRef.current);
        }
        const firstY = highlight.rects[0]?.yPercent ?? 0.1;
        scrollToPageInternal(highlight.pageIndex, firstY);
        setPulsedHighlightId(highlight.id);
        window.setTimeout(() => {
          setPulsedHighlightId((prev) => (prev === highlight.id ? null : prev));
        }, 2000);
      },
    }));

    const handleScroll = () => {
      const container = scrollRef.current;
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      const probeY = containerRect.top + containerRect.height * 0.25;
      const pages = container.querySelectorAll<HTMLElement>('[data-notes-page]');
      let bestIdx = currentPageRef.current;
      let bestDist = Number.POSITIVE_INFINITY;

      pages.forEach((node) => {
        const r = node.getBoundingClientRect();
        const idx = Number(node.dataset.notesPage);
        if (!Number.isFinite(idx)) return;
        if (r.top <= probeY && r.bottom >= probeY) {
          bestIdx = idx;
          bestDist = 0;
          return;
        }
        const dist = Math.min(Math.abs(r.top - probeY), Math.abs(r.bottom - probeY));
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });

      if (bestIdx !== currentPageRef.current) {
        onCurrentPageChange(bestIdx);
      }
      onScrollNotify?.();
    };

    // Textauswahl im PDF-TextLayer erkennen und Kontext-Popover öffnen
    const handleMouseUp = () => {
      if (interactionMode !== 'select') return;
      const outer = outerRef.current;
      if (!outer) return;

      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
      const text = sel.toString().replace(/\s+/g, ' ').trim();
      if (!text || text.length < 2) return;

      const range = sel.getRangeAt(0);
      const startNode =
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement;
      const pageEl = startNode?.closest('[data-notes-page]') as HTMLElement | null;
      if (!pageEl || !scrollRef.current?.contains(pageEl)) return;

      const pageIndex = Number(pageEl.dataset.notesPage);
      if (!Number.isFinite(pageIndex)) return;

      const rects = normalizeSelectionRects(range, pageEl);
      if (rects.length === 0) return;

      const outerRect = outer.getBoundingClientRect();
      const rangeRect = range.getBoundingClientRect();
      const anchorTopPx = Math.max(
        10,
        Math.min(outerRect.height - 190, rangeRect.bottom - outerRect.top + 8)
      );
      const anchorLeftPx = Math.max(
        10,
        Math.min(outerRect.width - 310, rangeRect.left - outerRect.left)
      );

      setActiveHighlightPopover(null);
      setSelectionDraft({
        pageIndex,
        text,
        rects,
        anchorTopPx,
        anchorLeftPx,
        colorId: defaultColorId,
        comment: '',
        tagsInput: '',
      });
    };

    const commitSelectionDraft = (colorId: PdfNotesSemanticColorId, sendAsQuote: boolean) => {
      if (!selectionDraft) return;
      const newHighlight: PdfNotesHighlight = {
        id: `hl_${crypto.randomUUID().slice(0, 8)}`,
        pageIndex: selectionDraft.pageIndex,
        rects: selectionDraft.rects,
        text: selectionDraft.text,
        colorId,
        comment: selectionDraft.comment.trim() || undefined,
        tags: parseTagInput(selectionDraft.tagsInput),
        linkedNoteIds: [],
        createdAt: Date.now(),
      };
      onCreateHighlight(newHighlight, sendAsQuote);
      window.getSelection()?.removeAllRanges();
      setSelectionDraft(null);
    };

    const handleHighlightClick = (
      highlight: PdfNotesHighlight,
      clientX: number,
      clientY: number
    ) => {
      const outer = outerRef.current;
      if (!outer) return;
      const outerRect = outer.getBoundingClientRect();
      setSelectionDraft(null);
      setActiveHighlightPopover({
        highlightId: highlight.id,
        top: Math.max(10, Math.min(outerRect.height - 230, clientY - outerRect.top + 10)),
        left: Math.max(10, Math.min(outerRect.width - 310, clientX - outerRect.left - 80)),
      });
    };

    const startSplitResize = (e: React.PointerEvent) => {
      e.preventDefault();
      const outer = outerRef.current;
      if (!outer) return;
      const isHorizontal = pinnedDockPosition === 'left' || pinnedDockPosition === 'right';
      const startCoord = isHorizontal ? e.clientX : e.clientY;
      const startPct = splitPercent;
      const totalSize = (isHorizontal ? outer.clientWidth : outer.clientHeight) || 600;
      const sign = pinnedDockPosition === 'bottom' || pinnedDockPosition === 'right' ? -1 : 1;

      const onMove = (ev: PointerEvent) => {
        const curCoord = isHorizontal ? ev.clientX : ev.clientY;
        const deltaPct = (((curCoord - startCoord) * sign) / totalSize) * 100;
        setSplitPercent(Math.max(20, Math.min(72, startPct + deltaPct)));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };
      document.body.style.cursor = isHorizontal ? 'col-resize' : 'row-resize';
      document.body.style.userSelect = 'none';
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    const startFloatingDrag = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const outer = outerRef.current;
      if (!outer) return;
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const originX = floatingPos.x;
      const originY = floatingPos.y;
      const outerW = outer.clientWidth;
      const outerH = outer.clientHeight;

      const onMove = (ev: PointerEvent) => {
        const nextX = Math.max(8, Math.min(Math.max(8, outerW - 240), originX + (ev.clientX - startX)));
        const nextY = Math.max(8, Math.min(Math.max(8, outerH - 120), originY + (ev.clientY - startY)));
        setFloatingPos({ x: nextX, y: nextY });
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };
      document.body.style.cursor = 'move';
      document.body.style.userSelect = 'none';
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    const activeHighlight = activeHighlightPopover
      ? highlights.find((h) => h.id === activeHighlightPopover.highlightId) || null
      : null;

    const themeMeta = READER_THEMES[theme];
    const pageNumbers = Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1);

    // Highlights & Snapshots nach Seite gruppieren (für schnelles Rendering bei 300+ Seiten)
    const highlightsByPage = new Map<number, PdfNotesHighlight[]>();
    for (const h of highlights) {
      const list = highlightsByPage.get(h.pageIndex);
      if (list) list.push(h);
      else highlightsByPage.set(h.pageIndex, [h]);
    }
    const snapshotsByPage = new Map<number, PdfNotesSnapshot[]>();
    for (const s of snapshots) {
      const list = snapshotsByPage.get(s.pageIndex);
      if (list) list.push(s);
      else snapshotsByPage.set(s.pageIndex, [s]);
    }

    const isPinnedSide = pinnedDockPosition === 'left' || pinnedDockPosition === 'right';
    const pinnedPaneNode =
      pinnedPageIndex !== null ? (
        <NotesPinnedSplitPane
          pdfDoc={pdfDoc}
          pdfBytes={pdfBytes}
          pinnedPageIndex={pinnedPageIndex}
          pageLabels={pageLabels}
          onPinnedPageChange={onPinnedPageChange}
          scale={scale}
          theme={theme}
          dockPosition={pinnedDockPosition}
          onDockPositionChange={setPinnedDockPosition}
          onFloatingDragStart={startFloatingDrag}
          onNotify={onNotify}
          onUnpin={onUnpinSplit}
        />
      ) : null;

    const resizeDividerNode =
      pinnedPageIndex !== null && pinnedDockPosition !== 'floating' ? (
        <div
          role="separator"
          aria-orientation={isPinnedSide ? 'vertical' : 'horizontal'}
          onPointerDown={startSplitResize}
          className={`${
            isPinnedSide ? 'w-1.5 cursor-col-resize' : 'h-1.5 cursor-row-resize'
          } shrink-0 bg-slate-300/70 hover:bg-blue-400 transition-colors`}
          title={
            isPinnedSide
              ? 'Breite der angehefteten Ansicht anpassen'
              : 'Höhe der angehefteten Ansicht anpassen'
          }
        />
      ) : null;

    return (
      <div
        ref={outerRef}
        className={`relative flex-1 min-h-0 flex ${
          pinnedPageIndex !== null && isPinnedSide ? 'flex-row' : 'flex-col'
        } ${themeMeta.containerBg} transition-colors`}
      >
        {/* Angeheftete Ansicht oben oder links */}
        {pinnedPageIndex !== null &&
          (pinnedDockPosition === 'top' || pinnedDockPosition === 'left') && (
            <>
              <div
                className="min-h-0 min-w-0 shrink-0"
                style={isPinnedSide ? { width: `${splitPercent}%` } : { height: `${splitPercent}%` }}
              >
                {pinnedPaneNode}
              </div>
              {resizeDividerNode}
            </>
          )}

        {/* Haupt-Lesespalte (Snapshot-Hinweis + Scrollbereich) */}
        <div className="flex flex-1 min-w-0 min-h-0 flex-col">
          {/* Snapshot-Modus Hinweisbanner */}
          {interactionMode === 'snapshot' && (
            <div className="flex items-center justify-center gap-2 border-b border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-medium text-blue-900 shrink-0">
              <Camera className="h-3.5 w-3.5 text-blue-700" />
              <span>
                Snapshot-Werkzeug aktiv: Rechteck auf einer PDF-Seite aufziehen, um Grafik, Tabelle
                oder Formel zu übernehmen.
              </span>
            </div>
          )}

          {/* Haupt-Scrollbereich */}
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            onMouseUp={handleMouseUp}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                setActiveHighlightPopover(null);
              }
            }}
            className="flex-1 min-h-0 overflow-auto p-4 sm:p-5 space-y-4"
          >
            {pageNumbers.map((pageNum) => (
              <LazyPdfPage
                key={pageNum}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                pageLabel={formatPageLabel(pageNum - 1, pageLabels)}
                scale={scale}
                defaultWidthPt={baseSizePt.w}
                defaultHeightPt={baseSizePt.h}
                theme={theme}
                interactionMode={interactionMode}
                pageHighlights={highlightsByPage.get(pageNum - 1) || []}
                pageSnapshots={snapshotsByPage.get(pageNum - 1) || []}
                pulsedHighlightId={pulsedHighlightId}
                scrollRootRef={scrollRef}
                onHighlightClick={handleHighlightClick}
                onSnapshotCreated={onCreateSnapshot}
              />
            ))}
          </div>
        </div>

        {/* Angeheftete Ansicht unten oder rechts */}
        {pinnedPageIndex !== null &&
          (pinnedDockPosition === 'bottom' || pinnedDockPosition === 'right') && (
            <>
              {resizeDividerNode}
              <div
                className="min-h-0 min-w-0 shrink-0"
                style={isPinnedSide ? { width: `${splitPercent}%` } : { height: `${splitPercent}%` }}
              >
                {pinnedPaneNode}
              </div>
            </>
          )}

        {/* Frei verschiebbares schwebendes Fenster innerhalb des Tabs */}
        {pinnedPageIndex !== null && pinnedDockPosition === 'floating' && (
          <div
            className="absolute z-[25] resize overflow-hidden rounded-xl"
            style={{
              left: floatingPos.x,
              top: floatingPos.y,
              width: 420,
              height: 400,
              minWidth: 280,
              minHeight: 220,
              maxWidth: 'calc(100% - 16px)',
              maxHeight: 'calc(100% - 16px)',
            }}
          >
            {pinnedPaneNode}
          </div>
        )}

        {/* Kontext-Popover bei neuer Textauswahl */}
        {selectionDraft && (
          <div
            role="dialog"
            aria-label="Textauswahl markieren"
            style={{ top: selectionDraft.anchorTopPx, left: selectionDraft.anchorLeftPx }}
            className="absolute z-30 w-[296px] rounded-xl border border-slate-200 bg-white p-3 shadow-2xl space-y-2.5 text-xs"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">
                Auswahl · {formatPageRef(selectionDraft.pageIndex, pageLabels)}
              </span>
              <button
                type="button"
                onClick={() => setSelectionDraft(null)}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Schließen"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 5 semantische Farben */}
            <div className="flex items-center gap-1.5">
              {SEMANTIC_COLOR_PRESETS.map((preset) => {
                const label = customColorLabels?.[preset.id] || preset.defaultLabel;
                const active = selectionDraft.colorId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectionDraft({ ...selectionDraft, colorId: preset.id })}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${
                      active ? 'scale-110 border-slate-900 shadow-xs' : 'border-white shadow-2xs hover:scale-105'
                    }`}
                    style={{ backgroundColor: preset.swatchHex }}
                    title={label}
                    aria-label={`Farbe: ${label}`}
                  />
                );
              })}
              <span className="ml-1 truncate text-[11px] font-medium text-slate-600">
                {customColorLabels?.[selectionDraft.colorId] ||
                  getSemanticColorPreset(selectionDraft.colorId).defaultLabel}
              </span>
            </div>

            <input
              type="text"
              value={selectionDraft.comment}
              onChange={(e) =>
                setSelectionDraft({ ...selectionDraft, comment: e.target.value })
              }
              placeholder="Kommentar (optional)…"
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
            />
            <input
              type="text"
              value={selectionDraft.tagsInput}
              onChange={(e) =>
                setSelectionDraft({ ...selectionDraft, tagsInput: e.target.value })
              }
              placeholder="#Tags (z. B. #theorie #quelle)"
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
            />

            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => commitSelectionDraft(selectionDraft.colorId, false)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
              >
                Nur markieren
              </button>
              <button
                type="button"
                onClick={() => commitSelectionDraft(selectionDraft.colorId, true)}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800"
              >
                <MessageSquareQuote className="h-3.5 w-3.5 shrink-0" />
                <span>Als Zitat</span>
              </button>
            </div>
          </div>
        )}

        {/* Popover für bestehende Markierung */}
        {activeHighlight && activeHighlightPopover && (
          <div
            role="dialog"
            aria-label="Markierung bearbeiten"
            style={{ top: activeHighlightPopover.top, left: activeHighlightPopover.left }}
            className="absolute z-30 w-[300px] rounded-xl border border-slate-200 bg-white p-3 shadow-2xl space-y-2.5 text-xs"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">
                Markierung · {formatPageRef(activeHighlight.pageIndex, pageLabels)}
              </span>
              <button
                type="button"
                onClick={() => setActiveHighlightPopover(null)}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700 line-clamp-3">
              „{activeHighlight.text}“
            </p>

            <div className="flex items-center gap-1.5">
              {SEMANTIC_COLOR_PRESETS.map((preset) => {
                const label = customColorLabels?.[preset.id] || preset.defaultLabel;
                const active = activeHighlight.colorId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateHighlight(activeHighlight.id, { colorId: preset.id })}
                    className={`h-5 w-5 rounded-full border-2 ${
                      active ? 'scale-110 border-slate-900' : 'border-white shadow-2xs'
                    }`}
                    style={{ backgroundColor: preset.swatchHex }}
                    title={label}
                  />
                );
              })}
            </div>

            <input
              type="text"
              value={activeHighlight.comment || ''}
              onChange={(e) =>
                onUpdateHighlight(activeHighlight.id, { comment: e.target.value })
              }
              placeholder="Kommentar hinzufügen…"
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
            />

            <input
              type="text"
              value={activeHighlight.tags.map((t) => `#${t}`).join(' ')}
              onChange={(e) =>
                onUpdateHighlight(activeHighlight.id, { tags: parseTagInput(e.target.value) })
              }
              placeholder="#Tags…"
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 focus:border-blue-500 focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  onDeleteHighlight(activeHighlight.id);
                  setActiveHighlightPopover(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Löschen</span>
              </button>
              <div className="flex items-center gap-1">
                {linkedHighlightIds?.has(activeHighlight.id) && onJumpToNoteForHighlight && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToNoteForHighlight(activeHighlight.id);
                      setActiveHighlightPopover(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                    title="Zur verknüpften Stelle im Notizdokument springen"
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                    <span>In Notiz</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onQuoteHighlight(activeHighlight);
                    setActiveHighlightPopover(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800"
                >
                  <MessageSquareQuote className="h-3.5 w-3.5" />
                  <span>Zitat</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Schwebender Zurück-Button nach Kapitel-/Verweissprüngen */}
        {returnPageIndex !== null && returnPageIndex !== currentPageIndex && (
          <button
            type="button"
            onClick={() => {
              const target = returnPageIndex;
              setReturnPageIndex(null);
              scrollToPageInternal(target);
            }}
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-lg hover:bg-blue-700 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Zurück zu Seite {formatPageLabel(returnPageIndex, pageLabels)}</span>
          </button>
        )}
      </div>
    );
  }
);

NotesLazyPdfReader.displayName = 'NotesLazyPdfReader';
