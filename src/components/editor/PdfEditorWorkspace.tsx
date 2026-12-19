import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Circle,
  Columns2,
  Diamond,
  Download,
  FileText,
  FolderOpen,
  HelpCircle,
  Highlighter,
  Link2,
  Loader2,
  Minus,
  PaintBucket,
  Plus,
  Save,
  Sparkles,
  Square,
  Star,
  Trash2,
  Triangle,
  Type,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { TOOLS_CATALOG } from '../../data/toolsCatalog';
import { usePrivacyEngine } from '../../context/PrivacyEngineContext';
import type {
  CompanionArrowLink,
  EditorProjectData,
  PdfEditorToolMode,
  PdfShapeAnnotation,
  PdfTextBoxAnnotation,
} from '../../types/tools';
import { ToolHeader } from '../common/ToolHeader';
import { FileDropZone } from '../common/FileDropZone';
import { loadPdfDocument } from '../../utils/pdfJsHelper';
import { runPdfWorker } from '../../workers/workerClient';
import { downloadBlob, downloadBytes, stripExtension } from '../../utils/download';
import {
  deleteProjectFromIndexedDb,
  listProjectsFromIndexedDb,
  parseProjectFromJsonFile,
  saveProjectToIndexedDb,
  serializeProjectToJsonBlob,
} from '../../utils/projectStorage';
import {
  hasCompanionContent,
  parseCompanionHtmlToBlocks,
} from '../../utils/companionHtmlParser';
import { PdfEditPageCanvas } from './PdfEditPageCanvas';
import { CompanionEditorPane } from './CompanionEditorPane';
import { CompanionExportPreview } from './CompanionExportPreview';

interface RenderedArrowCoord {
  id: string;
  targetPageIndex: number;
  targetYPercent: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  startVisible: boolean;
  targetVisible: boolean;
  curveVisible: boolean;
}

interface ArrowClipBounds {
  leftPaneRight: number;
  leftPaneTop: number;
  containerW: number;
  containerH: number;
}

const QuestionGlyph: React.FC<{ className?: string }> = ({ className }) => (
  <span className={`inline-flex items-center justify-center font-bold leading-none text-[13px] ${className ?? ''}`}>
    ?
  </span>
);

const ExclamationGlyph: React.FC<{ className?: string }> = ({ className }) => (
  <span className={`inline-flex items-center justify-center font-bold leading-none text-[13px] ${className ?? ''}`}>
    !
  </span>
);

interface ToolButtonDef {
  mode: PdfEditorToolMode;
  label: string;
  shortLabel: string;
  group: 'text' | 'symbol' | 'shape';
  icon: React.FC<{ className?: string }>;
}

const TOOL_BUTTONS: ToolButtonDef[] = [
  { mode: 'text', label: 'Textfeld', shortLabel: 'Text', group: 'text', icon: Type },
  { mode: 'check', label: 'Haken (richtig)', shortLabel: 'Haken', group: 'symbol', icon: Check },
  { mode: 'cross', label: 'Kreuz (falsch)', shortLabel: 'Kreuz', group: 'symbol', icon: X },
  { mode: 'star', label: 'Stern', shortLabel: 'Stern', group: 'symbol', icon: Star },
  { mode: 'question', label: 'Fragezeichen', shortLabel: 'Frage', group: 'symbol', icon: QuestionGlyph },
  { mode: 'exclamation', label: 'Ausrufezeichen', shortLabel: 'Hinweis', group: 'symbol', icon: ExclamationGlyph },
  { mode: 'rect', label: 'Rechteck', shortLabel: 'Rechteck', group: 'shape', icon: Square },
  { mode: 'circle', label: 'Kreis / Ellipse', shortLabel: 'Kreis', group: 'shape', icon: Circle },
  { mode: 'triangle', label: 'Dreieck', shortLabel: 'Dreieck', group: 'shape', icon: Triangle },
  { mode: 'diamond', label: 'Raute', shortLabel: 'Raute', group: 'shape', icon: Diamond },
  { mode: 'line', label: 'Linie', shortLabel: 'Linie', group: 'shape', icon: Minus },
  { mode: 'arrow', label: 'Pfeil', shortLabel: 'Pfeil', group: 'shape', icon: ArrowUpRight },
  { mode: 'highlight', label: 'Textmarker', shortLabel: 'Marker', group: 'shape', icon: Highlighter },
];

const FILLABLE_TOOL_MODES: ReadonlySet<PdfEditorToolMode> = new Set([
  'rect',
  'circle',
  'triangle',
  'diamond',
  'star',
]);

const TOOLBAR_COLORS = [
  { value: '#dc2626', label: 'Rot' },
  { value: '#047857', label: 'Grün' },
  { value: '#1d4ed8', label: 'Blau' },
  { value: '#eab308', label: 'Gelb' },
  { value: '#7c3aed', label: 'Violett' },
  { value: '#0f172a', label: 'Schwarz' },
];

export const PdfEditorWorkspace: React.FC = () => {
  const tool = TOOLS_CATALOG.find((t) => t.id === 'edit')!;
  const {
    setActiveEngine,
    addProcessedBytes,
    startProcessing,
    stopProcessing,
    isProcessing,
    setUnderTheHoodToolId,
  } = usePrivacyEngine();

  const [projectId, setProjectId] = useState<string>(() => crypto.randomUUID());
  const [projectLoadVersion, setProjectLoadVersion] = useState(0);
  const [pdfFileName, setPdfFileName] = useState<string>('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfDoc, setPdfDoc] = useState<Awaited<ReturnType<typeof loadPdfDocument>> | null>(null);
  const [firstPageSizePt, setFirstPageSizePt] = useState<{ widthPt: number; heightPt: number }>({
    widthPt: 595,
    heightPt: 842,
  });
  const [zoom, setZoom] = useState(1.15);

  const [annotations, setAnnotations] = useState<PdfTextBoxAnnotation[]>([]);
  const [activeAnnotId, setActiveAnnotId] = useState<string | null>(null);
  const [defaultLineHeight, setDefaultLineHeight] = useState<number>(1.3);

  // Markierungen & geometrische Formen auf dem PDF
  const [shapes, setShapes] = useState<PdfShapeAnnotation[]>([]);
  const [activeShapeId, setActiveShapeId] = useState<string | null>(null);
  const [activeToolMode, setActiveToolMode] = useState<PdfEditorToolMode>('text');
  const [toolColor, setToolColor] = useState<string>('#dc2626');
  const [toolStrokeWidth, setToolStrokeWidth] = useState<number>(2);
  const [toolFilled, setToolFilled] = useState<boolean>(false);

  // Split-Screen Begleitdokument (seitenweise passend zu den PDF-Seiten)
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitRatio, setSplitRatio] = useState(0.4);
  const [companionPagesHtml, setCompanionPagesHtml] = useState<string[]>([]);
  const [companionLineHeight, setCompanionLineHeight] = useState<number>(1.45);
  const [companionWidthPt, setCompanionWidthPt] = useState<number>(320);
  const [arrows, setArrows] = useState<CompanionArrowLink[]>([]);
  const [selectedArrowId, setSelectedArrowId] = useState<string | null>(null);
  const [scrollSyncEnabled, setScrollSyncEnabled] = useState(true);

  // Export-Auswahldialog (mit / ohne Begleitdokument)
  const [exportChoiceOpen, setExportChoiceOpen] = useState(false);

  // Live Pfeil-Ziehen
  const [activeDragArrow, setActiveDragArrow] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // SVG-Overlay Geometrie
  const [renderedArrows, setRenderedArrows] = useState<RenderedArrowCoord[]>([]);
  const [arrowClipBounds, setArrowClipBounds] = useState<ArrowClipBounds>({
    leftPaneRight: 0,
    leftPaneTop: 0,
    containerW: 0,
    containerH: 0,
  });
  const [savedProjectsModal, setSavedProjectsModal] = useState(false);
  const [savedProjects, setSavedProjects] = useState<EditorProjectData[]>([]);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Refs für Split-Container, Panes, Seiten & Editor-API
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const leftScrollRef = useRef<HTMLDivElement | null>(null);
  const rightScrollRef = useRef<HTMLDivElement | null>(null);
  const pageOriginRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const editorApiRef = useRef<{
    removeAnchorMarkById: (anchorId: string) => void;
    getAnchorElement: (anchorId: string) => HTMLElement | null;
    getPageElement: (pageIndex: number) => HTMLElement | null;
  } | null>(null);

  // UX-Schutz für Auto-Scroll-Sync (pausiert nur bei echtem Tippen oder manuellem Scrollen links!)
  const pauseSyncUntilRef = useRef<number>(0);

  useEffect(() => {
    setActiveEngine('pdf-lib');
  }, [setActiveEngine]);

  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    pdfDoc
      .getPage(1)
      .then((page) => {
        if (cancelled) return;
        const vp = page.getViewport({ scale: 1 });
        setFirstPageSizePt({ widthPt: vp.width, heightPt: vp.height });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdfDoc]);

  const normalizePagesArray = (numPages: number, existing?: string[], legacyHtml?: string) => {
    const arr = Array.from({ length: numPages }, (_, i) => existing?.[i] ?? '');
    if ((!existing || existing.length === 0) && legacyHtml && numPages > 0) {
      arr[0] = legacyHtml;
    }
    return arr;
  };

  const handleFilesSelected = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const doc = await loadPdfDocument(bytes);

    setProjectId(crypto.randomUUID());
    setAnnotations([]);
    setActiveAnnotId(null);
    setShapes([]);
    setActiveShapeId(null);
    setActiveToolMode('text');
    setArrows([]);
    setSelectedArrowId(null);
    setCompanionPagesHtml(Array(doc.numPages).fill(''));
    setCompanionLineHeight(1.45);
    setCompanionWidthPt(320);
    setDefaultLineHeight(1.3);
    setProjectLoadVersion((v) => v + 1);
    setPdfBytes(bytes);
    setPdfFileName(file.name);
    setPdfDoc(doc);
  };

  // Globaler Abbruch/Abwählen bei Klick außerhalb (inkl. obere Menüleisten) sowie Esc & Entf
  useEffect(() => {
    const onPointerDownCapture = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (activeAnnotId && !target.closest('[data-pdf-annot-box]')) {
        setAnnotations((prev) =>
          prev.filter((a) => !(a.id === activeAnnotId && !a.text.trim()))
        );
        setActiveAnnotId(null);
      }

      if (
        activeShapeId &&
        !target.closest('[data-pdf-shape-box]') &&
        !target.closest('[data-pdf-shape-toolbar]')
      ) {
        setActiveShapeId(null);
      }

      if (selectedArrowId && !target.closest('[data-pdf-arrow-ui]')) {
        setSelectedArrowId(null);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (exportChoiceOpen) {
          setExportChoiceOpen(false);
          return;
        }
        if (savedProjectsModal) {
          setSavedProjectsModal(false);
          return;
        }
        if (activeAnnotId) {
          setAnnotations((prev) =>
            prev.filter((a) => !(a.id === activeAnnotId && !a.text.trim()))
          );
          setActiveAnnotId(null);
          return;
        }
        if (activeShapeId) {
          setActiveShapeId(null);
          return;
        }
        if (selectedArrowId) {
          setSelectedArrowId(null);
          return;
        }
        if (activeToolMode !== 'text') {
          setActiveToolMode('text');
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && activeShapeId) {
        const activeEl = document.activeElement as HTMLElement | null;
        if (
          activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        setShapes((prev) => prev.filter((s) => s.id !== activeShapeId));
        setActiveShapeId(null);
      }
    };

    window.addEventListener('pointerdown', onPointerDownCapture, { capture: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    activeAnnotId,
    activeShapeId,
    selectedArrowId,
    activeToolMode,
    exportChoiceOpen,
    savedProjectsModal,
  ]);

  // Auto-Save in IndexedDB (debounced)
  useEffect(() => {
    if (!pdfBytes) return;
    const timer = window.setTimeout(() => {
      const copy = new Uint8Array(pdfBytes.byteLength);
      copy.set(pdfBytes);
      saveProjectToIndexedDb({
        version: 1,
        id: projectId,
        name: stripExtension(pdfFileName) || 'Unbenanntes Projekt',
        updatedAt: Date.now(),
        pdfFileName,
        pdfBytes: copy.buffer,
        annotations,
        shapes,
        companionHtml: companionPagesHtml.join('\n'),
        companionPagesHtml,
        companionLineHeight,
        companionWidthPt,
        arrows,
      }).catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    pdfBytes,
    pdfFileName,
    projectId,
    annotations,
    shapes,
    companionPagesHtml,
    companionLineHeight,
    companionWidthPt,
    arrows,
  ]);

  // Dynamische Pfeil-Geometrie via requestAnimationFrame + ResizeObserver + MutationObserver
  const scheduleArrowUpdate = useCallback(() => {
    window.requestAnimationFrame(() => {
      const container = splitContainerRef.current;
      const leftPane = leftScrollRef.current;
      const rightPane = rightScrollRef.current;
      const api = editorApiRef.current;
      if (!container || !leftPane || !rightPane || !api || !splitEnabled) {
        setRenderedArrows([]);
        return;
      }

      const containerRect = container.getBoundingClientRect();
      const leftRect = leftPane.getBoundingClientRect();
      const rightRect = rightPane.getBoundingClientRect();

      setArrowClipBounds({
        leftPaneRight: Math.max(0, leftRect.right - containerRect.left),
        leftPaneTop: Math.max(0, leftRect.top - containerRect.top),
        containerW: containerRect.width,
        containerH: containerRect.height,
      });

      const next: RenderedArrowCoord[] = [];

      for (const link of arrows) {
        const anchorEl = api.getAnchorElement(link.anchorId);
        const pageEl = pageOriginRefs.current.get(link.target.pageIndex);
        if (!anchorEl) continue;

        const clientRects = anchorEl.getClientRects();
        const anchorRect =
          clientRects.length > 0 ? clientRects[0] : anchorEl.getBoundingClientRect();

        // Start: sauber am rechten Innenrand (vor eventueller Scrollbar) auf Höhe der Wort-Zeile
        const startClientX = leftRect.left + leftPane.clientWidth - 6;
        const startClientY = anchorRect.top + anchorRect.height / 2;

        const startVisible =
          startClientY >= leftRect.top + 4 && startClientY <= leftRect.bottom - 4;

        let targetClientX = startClientX + 60;
        let targetClientY = startClientY;
        let targetVisible = false;

        if (pageEl) {
          const pageRect = pageEl.getBoundingClientRect();
          if (pageRect.width > 0 && pageRect.height > 0) {
            targetClientX = pageRect.left + link.target.xPercent * pageRect.width;
            targetClientY = pageRect.top + link.target.yPercent * pageRect.height;
            targetVisible =
              targetClientY >= rightRect.top + 4 &&
              targetClientY <= rightRect.bottom - 4 &&
              targetClientX >= rightRect.left &&
              targetClientX <= rightRect.right;
          }
        }

        const x1 = startClientX - containerRect.left;
        const y1 = startClientY - containerRect.top;
        const x2 = targetClientX - containerRect.left;
        const y2 = targetClientY - containerRect.top;
        const curveVisible =
          startVisible ||
          targetVisible ||
          (Math.max(y1, y2) >= -30 && Math.min(y1, y2) <= containerRect.height + 30);

        next.push({
          id: link.id,
          targetPageIndex: link.target.pageIndex,
          targetYPercent: link.target.yPercent,
          x1,
          y1,
          x2,
          y2,
          color: link.color,
          startVisible,
          targetVisible,
          curveVisible,
        });
      }

      setRenderedArrows(next);
    });
  }, [arrows, splitEnabled]);

  useEffect(() => {
    if (!splitEnabled) return;
    scheduleArrowUpdate();
    const lateTimer = window.setTimeout(scheduleArrowUpdate, 120);

    const container = splitContainerRef.current;
    const leftPane = leftScrollRef.current;
    const rightPane = rightScrollRef.current;

    const resizeObs = new ResizeObserver(() => scheduleArrowUpdate());
    if (container) resizeObs.observe(container);
    if (leftPane) resizeObs.observe(leftPane);
    if (rightPane) resizeObs.observe(rightPane);

    const mutObs = new MutationObserver(() => scheduleArrowUpdate());
    if (leftPane) {
      mutObs.observe(leftPane, { childList: true, subtree: true, characterData: true });
    }

    window.addEventListener('resize', scheduleArrowUpdate);
    return () => {
      window.clearTimeout(lateTimer);
      resizeObs.disconnect();
      mutObs.disconnect();
      window.removeEventListener('resize', scheduleArrowUpdate);
    };
  }, [
    splitEnabled,
    scheduleArrowUpdate,
    zoom,
    annotations,
    shapes,
    splitRatio,
    companionPagesHtml,
    pdfDoc,
    projectLoadVersion,
  ]);

  // Direktes, verzögerungsfreies Auto-Scroll-Sync beim Scrollen rechts im PDF
  const handleRightPaneScroll = () => {
    scheduleArrowUpdate();

    if (!scrollSyncEnabled || !splitEnabled || Date.now() < pauseSyncUntilRef.current) {
      return;
    }

    const rightPane = rightScrollRef.current;
    const leftPane = leftScrollRef.current;
    const api = editorApiRef.current;
    if (!rightPane || !leftPane || !api) return;

    const rightMaxScroll = Math.max(0, rightPane.scrollHeight - rightPane.clientHeight);
    const leftMaxScroll = Math.max(0, leftPane.scrollHeight - leftPane.clientHeight);
    if (leftMaxScroll <= 0) return;

    const rightRect = rightPane.getBoundingClientRect();
    const leftRect = leftPane.getBoundingClientRect();
    const viewportMidY = rightRect.top + rightRect.height / 2;

    // 1) Prüfe, ob ein Pfeil-Zielpunkt im sichtbaren Bereich nahe der Mitte des PDF-Viewports liegt
    let bestArrow: CompanionArrowLink | null = null;
    let bestArrowTargetY = 0;
    let bestDist = Infinity;

    for (const link of arrows) {
      const pageEl = pageOriginRefs.current.get(link.target.pageIndex);
      if (!pageEl) continue;
      const pageRect = pageEl.getBoundingClientRect();
      const targetY = pageRect.top + link.target.yPercent * pageRect.height;
      if (targetY < rightRect.top + 20 || targetY > rightRect.bottom - 20) continue;
      const dist = Math.abs(targetY - viewportMidY);
      if (dist < bestDist) {
        bestDist = dist;
        bestArrow = link;
        bestArrowTargetY = targetY;
      }
    }

    if (bestArrow) {
      const anchorEl = api.getAnchorElement(bestArrow.anchorId);
      if (anchorEl) {
        const anchorRect = anchorEl.getBoundingClientRect();
        const anchorAbsTop = leftPane.scrollTop + (anchorRect.top - leftRect.top);
        const desiredViewportOffset = Math.max(
          48,
          Math.min(leftRect.height - 64, bestArrowTargetY - rightRect.top)
        );
        leftPane.scrollTop = Math.max(
          0,
          Math.min(leftMaxScroll, anchorAbsTop - desiredViewportOffset)
        );
        return;
      }
    }

    // 2) Stufenlose, seitengetreue Proportional-Synchronisation von Anfang (0) bis Ende (max)
    const globalRatio = rightMaxScroll > 0 ? rightPane.scrollTop / rightMaxScroll : 0;
    const refY = rightRect.top + globalRatio * rightRect.height;

    let bestPageIdx = 0;
    let bestPageDist = Infinity;
    let bestPageFrac = 0;

    pageOriginRefs.current.forEach((pageEl, idx) => {
      const pr = pageEl.getBoundingClientRect();
      const dist =
        refY < pr.top ? pr.top - refY : refY > pr.bottom ? refY - pr.bottom : 0;
      if (dist < bestPageDist) {
        bestPageDist = dist;
        bestPageIdx = idx;
        bestPageFrac = Math.max(0, Math.min(1, (refY - pr.top) / Math.max(1, pr.height)));
      }
    });

    const compPageEl = api.getPageElement(bestPageIdx);
    if (!compPageEl) {
      leftPane.scrollTop = globalRatio * leftMaxScroll;
      return;
    }

    const compRect = compPageEl.getBoundingClientRect();
    const compStart = Math.max(0, leftPane.scrollTop + (compRect.top - leftRect.top) - 12);
    const nextCompEl = api.getPageElement(bestPageIdx + 1);
    const compEnd = nextCompEl
      ? Math.max(
          compStart,
          leftPane.scrollTop + (nextCompEl.getBoundingClientRect().top - leftRect.top) - 12
        )
      : leftMaxScroll;

    const targetScroll = compStart + bestPageFrac * Math.max(0, compEnd - compStart);
    leftPane.scrollTop = Math.max(0, Math.min(leftMaxScroll, targetScroll));
  };

  const handleLeftUserActivity = useCallback(() => {
    pauseSyncUntilRef.current = Date.now() + 2500;
  }, []);

  const handleScrollToArrowTarget = (pageIndex: number, yPercent: number) => {
    const rightPane = rightScrollRef.current;
    const pageEl = pageOriginRefs.current.get(pageIndex);
    if (!rightPane || !pageEl) return;
    const rightRect = rightPane.getBoundingClientRect();
    const pageRect = pageEl.getBoundingClientRect();
    const targetAbsTop =
      rightPane.scrollTop + (pageRect.top - rightRect.top) + yPercent * pageRect.height;
    rightPane.scrollTo({
      top: Math.max(0, targetAbsTop - rightRect.height * 0.4),
      behavior: 'smooth',
    });
  };

  // Pfeil-Ziehen vom Begleitdokument ins PDF
  const handleStartArrowDrag = useCallback(
    ({
      anchorId,
      anchorText,
      startClientX,
      startClientY,
      applyAnchorMark,
    }: {
      anchorId: string;
      anchorText: string;
      startClientX: number;
      startClientY: number;
      applyAnchorMark: () => void;
    }) => {
      const container = splitContainerRef.current;
      if (!container) return;

      const updateLine = (clientX: number, clientY: number) => {
        const rect = container.getBoundingClientRect();
        setActiveDragArrow({
          x1: startClientX - rect.left,
          y1: startClientY - rect.top,
          x2: clientX - rect.left,
          y2: clientY - rect.top,
        });
      };

      updateLine(startClientX, startClientY);

      const onMove = (ev: PointerEvent) => {
        updateLine(ev.clientX, ev.clientY);
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        setActiveDragArrow(null);

        for (const [pageIndex, pageEl] of pageOriginRefs.current.entries()) {
          const rect = pageEl.getBoundingClientRect();
          if (
            ev.clientX >= rect.left - 30 &&
            ev.clientX <= rect.right + 30 &&
            ev.clientY >= rect.top - 30 &&
            ev.clientY <= rect.bottom + 30
          ) {
            const xPercent = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
            const yPercent = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
            applyAnchorMark();
            setArrows((prev) => [
              ...prev,
              {
                id: crypto.randomUUID(),
                anchorId,
                anchorText,
                target: { pageIndex, xPercent, yPercent },
                color: '#1d4ed8',
              },
            ]);
            break;
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    []
  );

  // Bestehenden Pfeil-Endpunkt per Drag im PDF verschieben (oder bei kurzem Klick auswählen)
  const startArrowEndpointMove = (e: React.PointerEvent, arrowId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const findTargetFromPoint = (clientX: number, clientY: number) => {
      // 1. Direkter Treffer (inkl. Randtoleranz)
      for (const [pageIndex, pageEl] of pageOriginRefs.current.entries()) {
        const rect = pageEl.getBoundingClientRect();
        if (
          clientX >= rect.left - 35 &&
          clientX <= rect.right + 35 &&
          clientY >= rect.top - 25 &&
          clientY <= rect.bottom + 25
        ) {
          return {
            pageIndex,
            xPercent: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))),
            yPercent: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height))),
          };
        }
      }
      // 2. Fallback: Nächstgelegene Seite vertikal
      let bestPageIdx: number | null = null;
      let bestDist = Infinity;
      let bestTarget: { pageIndex: number; xPercent: number; yPercent: number } | null = null;
      pageOriginRefs.current.forEach((pageEl, pageIndex) => {
        const rect = pageEl.getBoundingClientRect();
        const dy = clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0;
        if (dy < bestDist) {
          bestDist = dy;
          bestPageIdx = pageIndex;
          bestTarget = {
            pageIndex,
            xPercent: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))),
            yPercent: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height))),
          };
        }
      });
      return bestPageIdx !== null ? bestTarget : null;
    };

    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 3) {
        moved = true;
      }
      if (!moved) return;
      const nextTarget = findTargetFromPoint(ev.clientX, ev.clientY);
      if (!nextTarget) return;
      setArrows((prev) =>
        prev.map((a) => (a.id === arrowId ? { ...a, target: nextTarget } : a))
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (!moved) {
        setSelectedArrowId((prev) => (prev === arrowId ? null : arrowId));
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleDeleteArrow = (arrowId: string) => {
    const targetArrow = arrows.find((a) => a.id === arrowId);
    setArrows((prev) => prev.filter((a) => a.id !== arrowId));
    if (targetArrow) {
      editorApiRef.current?.removeAnchorMarkById(targetArrow.anchorId);
    }
    if (selectedArrowId === arrowId) {
      setSelectedArrowId(null);
    }
  };

  // Split-Screen Trennbalken ziehen
  const startDividerResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;

    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const ratio = (ev.clientX - rect.left) / rect.width;
      setSplitRatio(Math.max(0.24, Math.min(0.68, ratio)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleAddAnnotAt = (pageIndex: number, xPt: number, yPt: number) => {
    const newId = crypto.randomUUID();
    setAnnotations((prev) => [
      ...prev,
      {
        id: newId,
        pageIndex,
        xPt,
        yPt,
        widthPt: 180,
        text: '',
        fontSize: 13,
        lineHeight: defaultLineHeight,
        color: '#0f172a',
      },
    ]);
    setActiveAnnotId(newId);
  };

  const handleUpdateAnnot = (id: string, patch: Partial<PdfTextBoxAnnotation>) => {
    if (typeof patch.lineHeight === 'number') {
      setDefaultLineHeight(patch.lineHeight);
    }
    setAnnotations((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const handleDeleteAnnot = (id: string) => {
    setAnnotations((prev) => prev.filter((a) => a.id !== id));
    if (activeAnnotId === id) setActiveAnnotId(null);
  };

  const handleAddShape = (shape: PdfShapeAnnotation) => {
    setShapes((prev) => [...prev, shape]);
    setActiveShapeId(shape.id);
  };

  const handleUpdateShape = (id: string, patch: Partial<PdfShapeAnnotation>) => {
    setShapes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleDeleteShape = (id: string) => {
    setShapes((prev) => prev.filter((s) => s.id !== id));
    if (activeShapeId === id) setActiveShapeId(null);
  };

  const handleDuplicateShape = (shape: PdfShapeAnnotation) => {
    const newId = crypto.randomUUID();
    const copy: PdfShapeAnnotation = {
      ...shape,
      id: newId,
      x1Pt: shape.x1Pt + 14,
      y1Pt: shape.y1Pt + 14,
      x2Pt: shape.x2Pt + 14,
      y2Pt: shape.y2Pt + 14,
    };
    setShapes((prev) => [...prev, copy]);
    setActiveShapeId(newId);
  };

  const handleSelectColor = (nextColor: string) => {
    setToolColor(nextColor);
    if (activeShapeId) {
      handleUpdateShape(activeShapeId, { color: nextColor });
    }
  };

  const handleChangeStrokeWidth = (delta: number) => {
    const currentShape = activeShapeId ? shapes.find((s) => s.id === activeShapeId) : undefined;
    const base = currentShape?.strokeWidth ?? toolStrokeWidth;
    const next = Math.max(1, Math.min(8, Number((base + delta).toFixed(1))));
    setToolStrokeWidth(next);
    if (activeShapeId) {
      handleUpdateShape(activeShapeId, { strokeWidth: next });
    }
  };

  const handleToggleFilled = () => {
    const currentShape = activeShapeId ? shapes.find((s) => s.id === activeShapeId) : undefined;
    const next = !(currentShape?.filled ?? toolFilled);
    setToolFilled(next);
    if (activeShapeId && currentShape && FILLABLE_TOOL_MODES.has(currentShape.kind)) {
      handleUpdateShape(activeShapeId, { filled: next });
    }
  };

  const handleSelectToolMode = (mode: PdfEditorToolMode) => {
    setActiveToolMode(mode);
    if (mode !== 'text') {
      setActiveAnnotId(null);
      if (mode === 'highlight') {
        setToolColor('#eab308');
      } else if (mode === 'check' && (toolColor === '#eab308' || toolColor === '#dc2626')) {
        setToolColor('#047857');
      } else if (mode === 'cross' && (toolColor === '#eab308' || toolColor === '#047857')) {
        setToolColor('#dc2626');
      } else if (mode === 'star' && toolColor === '#0f172a') {
        setToolColor('#eab308');
      } else if (toolColor === '#eab308' && mode !== 'star') {
        setToolColor('#1d4ed8');
      }
    } else {
      setActiveShapeId(null);
    }
  };

  const handlePageHtmlChange = useCallback((pageIndex: number, html: string) => {
    setCompanionPagesHtml((prev) => {
      const next = [...prev];
      next[pageIndex] = html;
      return next;
    });
  }, []);

  const executePdfExport = async (includeCompanion: boolean) => {
    if (!pdfBytes) return;
    setExportChoiceOpen(false);
    startProcessing(
      includeCompanion
        ? 'Exportiere PDF mit Begleitdokument & Pfeilen...'
        : 'Exportiere bearbeitetes PDF (inkl. Rand-Erweiterung)...',
      false
    );
    try {
      let outBytes: Uint8Array;
      if (includeCompanion) {
        const companionPagesBlocks = companionPagesHtml.map((html) =>
          parseCompanionHtmlToBlocks(html)
        );
        outBytes = (await runPdfWorker({
          action: 'export-edited-with-companion',
          pdfBytes,
          annotations,
          companionPagesBlocks,
          arrows,
          companionLineHeight,
          shapes,
          companionWidthPt,
        })) as Uint8Array;
      } else {
        outBytes = (await runPdfWorker({
          action: 'export-edited',
          pdfBytes,
          annotations,
          shapes,
        })) as Uint8Array;
      }

      addProcessedBytes(pdfBytes.byteLength);
      const suffix = includeCompanion ? '_mit_Begleitdokument.pdf' : '_bearbeitet.pdf';
      downloadBytes(outBytes, `${stripExtension(pdfFileName)}${suffix}`, 'application/pdf');
    } finally {
      stopProcessing();
    }
  };

  const handleClickExportPdf = () => {
    if (!pdfBytes) return;
    if (hasCompanionContent(companionPagesHtml, arrows)) {
      setExportChoiceOpen(true);
    } else {
      executePdfExport(false);
    }
  };

  const handleSaveNow = async () => {
    if (!pdfBytes) return;
    const copy = new Uint8Array(pdfBytes.byteLength);
    copy.set(pdfBytes);
    await saveProjectToIndexedDb({
      version: 1,
      id: projectId,
      name: stripExtension(pdfFileName) || 'Projekt',
      updatedAt: Date.now(),
      pdfFileName,
      pdfBytes: copy.buffer,
      annotations,
      shapes,
      companionHtml: companionPagesHtml.join('\n'),
      companionPagesHtml,
      companionLineHeight,
      companionWidthPt,
      arrows,
    });
    setSaveFeedback('Gesichert');
    window.setTimeout(() => setSaveFeedback(null), 2200);
  };

  const openSavedProjects = async () => {
    const list = await listProjectsFromIndexedDb();
    setSavedProjects(list);
    setSavedProjectsModal(true);
  };

  const loadSavedProject = async (proj: EditorProjectData) => {
    const bytes = new Uint8Array(proj.pdfBytes);
    const doc = await loadPdfDocument(bytes);
    const pages = normalizePagesArray(doc.numPages, proj.companionPagesHtml, proj.companionHtml);
    const loadedArrows = Array.isArray(proj.arrows) ? proj.arrows : [];

    setProjectId(proj.id);
    setAnnotations(Array.isArray(proj.annotations) ? proj.annotations : []);
    setActiveAnnotId(null);
    setShapes(Array.isArray(proj.shapes) ? proj.shapes : []);
    setActiveShapeId(null);
    setActiveToolMode('text');
    setCompanionPagesHtml(pages);
    setCompanionLineHeight(
      typeof proj.companionLineHeight === 'number' ? proj.companionLineHeight : 1.45
    );
    setCompanionWidthPt(
      typeof proj.companionWidthPt === 'number' ? proj.companionWidthPt : 320
    );
    setArrows(loadedArrows);
    setSelectedArrowId(null);
    setPdfBytes(bytes);
    setPdfFileName(proj.pdfFileName);
    setPdfDoc(doc);
    setProjectLoadVersion((v) => v + 1);

    if (hasCompanionContent(pages, loadedArrows)) {
      setSplitEnabled(true);
    }
    setSavedProjectsModal(false);
  };

  const handleExportProjectFile = () => {
    if (!pdfBytes) return;
    const copy = new Uint8Array(pdfBytes.byteLength);
    copy.set(pdfBytes);
    const blob = serializeProjectToJsonBlob({
      version: 1,
      id: projectId,
      name: stripExtension(pdfFileName) || 'Projekt',
      updatedAt: Date.now(),
      pdfFileName,
      pdfBytes: copy.buffer,
      annotations,
      shapes,
      companionHtml: companionPagesHtml.join('\n'),
      companionPagesHtml,
      companionLineHeight,
      companionWidthPt,
      arrows,
    });
    downloadBlob(blob, `${stripExtension(pdfFileName)}.lokalpdf.json`);
  };

  const projectControls = (
    <>
      <button
        type="button"
        onClick={openSavedProjects}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        title="Gespeicherte Projekte öffnen"
      >
        <FolderOpen className="h-3.5 w-3.5" />
        <span className="hidden xl:inline">Projekte</span>
      </button>
      <label
        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
        title="Projektdatei (.lokalpdf.json) laden"
      >
        <Upload className="h-3.5 w-3.5" />
        <span className="hidden xl:inline">Laden</span>
        <input
          type="file"
          accept=".json,.lokalpdf.json,application/json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) {
              const proj = await parseProjectFromJsonFile(file);
              await loadSavedProject(proj);
            }
            e.target.value = '';
          }}
        />
      </label>
    </>
  );

  if (!pdfDoc) {
    return (
      <section className="mx-auto max-w-[1200px] px-4 sm:px-6 py-6 space-y-5">
        <ToolHeader tool={tool} rightSlot={<div className="flex items-center gap-2">{projectControls}</div>} />
        <FileDropZone
          accept=".pdf"
          label="PDF zum Bearbeiten öffnen"
          subLabel="Sofort auf die Seite oder über den Rand hinaus schreiben · optional mit Begleitdokument"
          onFilesSelected={handleFilesSelected}
        />
      </section>
    );
  }

  return (
    <section className="mx-auto flex w-full flex-1 min-h-0 max-w-[1600px] flex-col px-2 sm:px-3 pt-1.5 pb-1.5 gap-1.5">
      {/* Kompakte zweizeilige Werkzeugleiste: Hauptaktionen oben, Symbole & geometrische Formen klar sichtbar darunter */}
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 shrink-0 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-display text-sm font-bold text-slate-900 mr-0.5">
              PDF bearbeiten
            </span>
            <div className="relative group">
              <button
                type="button"
                onClick={() => setUnderTheHoodToolId(tool.id)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-700"
                aria-label="Technik-Info zu PDF bearbeiten"
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
              <div
                role="tooltip"
                className="pointer-events-none hidden group-hover:block group-focus-within:block absolute left-0 top-full mt-2 z-50 w-72 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-xl"
              >
                <div className="text-[11px] font-semibold text-blue-700">{tool.engineLabel}</div>
                <p className="mt-0.5 text-xs font-semibold text-slate-900">{tool.underTheHood.summary}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  {tool.underTheHood.howItWorks}
                </p>
              </div>
            </div>

            <span className="h-4 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setSplitEnabled((s) => !s)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                splitEnabled
                  ? 'bg-blue-700 text-white'
                  : 'border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Begleitdokument {splitEnabled ? 'aus' : 'öffnen'}</span>
            </button>

            {splitEnabled && (
              <button
                type="button"
                onClick={() => setScrollSyncEnabled((s) => !s)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                  scrollSyncEnabled
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
                title="Begleitdokument beim Scrollen des PDFs automatisch mitbewegen"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>Scroll-Sync {scrollSyncEnabled ? 'aktiv' : 'aus'}</span>
              </button>
            )}

            <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-1 py-0.5 text-xs">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                className="p-0.5 text-slate-600 hover:text-slate-900"
                title="Verkleinern"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono tabular-nums px-1 text-[11px] text-slate-700">
                {Math.round(zoom * 100)} %
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.15).toFixed(2)))}
                className="p-0.5 text-slate-600 hover:text-slate-900"
                title="Vergrößern"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {saveFeedback && (
              <span className="text-[11px] font-medium text-emerald-700">{saveFeedback}</span>
            )}
            {projectControls}
            <button
              type="button"
              onClick={handleSaveNow}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              title="Lokal im Browser sichern"
            >
              <Save className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Sichern</span>
            </button>
            <button
              type="button"
              onClick={handleExportProjectFile}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              title="Als Projektdatei (.lokalpdf.json) speichern"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-700" />
              <span className="hidden md:inline">Projekt (.json)</span>
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={handleClickExportPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {isProcessing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Fertiges PDF exportieren</span>
            </button>
          </div>
        </div>

        {/* Zeile 2: Interaktive Werkzeuge (Text, Symbole, geometrische Formen, Farbe, Strichstärke & Füllung) */}
        <div
          data-pdf-shape-toolbar
          className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-slate-100 pt-1.5"
        >
          <div className="flex flex-wrap items-center gap-1">
            {(['text', 'symbol', 'shape'] as const).map((group, groupIdx) => (
              <React.Fragment key={group}>
                {groupIdx > 0 && (
                  <span className="h-4 w-px bg-slate-200 mx-0.5 hidden sm:inline-block" aria-hidden="true" />
                )}
                <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  {TOOL_BUTTONS.filter((b) => b.group === group).map(({ mode, label, shortLabel, icon: Icon }) => {
                    const active = activeToolMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => handleSelectToolMode(mode)}
                        title={label}
                        aria-pressed={active}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-blue-700 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-white hover:text-slate-900'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="hidden md:inline whitespace-nowrap">{shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </React.Fragment>
            ))}
          </div>

          {/* Stil-Steuerung: Farbe, Strichstärke & Füllung (wirkt auf neue & aktive Formen!) */}
          {(() => {
            const selectedShape = activeShapeId ? shapes.find((s) => s.id === activeShapeId) : undefined;
            const currentColor = selectedShape?.color ?? toolColor;
            const currentStroke = selectedShape?.strokeWidth ?? toolStrokeWidth;
            const currentFilled = selectedShape?.filled ?? toolFilled;
            const showFillToggle =
              FILLABLE_TOOL_MODES.has(activeToolMode) ||
              (selectedShape ? FILLABLE_TOOL_MODES.has(selectedShape.kind) : false);

            return (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5">
                <div className="flex items-center gap-1" role="group" aria-label="Farbwahl">
                  {TOOLBAR_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => handleSelectColor(c.value)}
                      className={`h-4 w-4 rounded-full border transition-transform ${
                        currentColor.toLowerCase() === c.value.toLowerCase()
                          ? 'border-slate-900 ring-1 ring-slate-900 scale-110'
                          : 'border-slate-300 hover:scale-105'
                      }`}
                      style={{ backgroundColor: c.value }}
                      title={`Farbe: ${c.label}`}
                      aria-label={`Farbe ${c.label}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={currentColor}
                    onChange={(e) => handleSelectColor(e.target.value)}
                    className="h-4.5 w-5 cursor-pointer border-0 bg-transparent p-0"
                    title="Eigene Farbe wählen"
                    aria-label="Eigene Farbe wählen"
                  />
                </div>

                <span className="h-4 w-px bg-slate-200" aria-hidden="true" />

                <div className="inline-flex items-center gap-0.5 text-[11px]" title="Strichstärke">
                  <button
                    type="button"
                    onClick={() => handleChangeStrokeWidth(-0.5)}
                    className="rounded p-0.5 text-slate-600 hover:bg-white hover:text-slate-900"
                    aria-label="Strichstärke verringern"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="font-mono tabular-nums px-1 text-slate-700 min-w-[2.1rem] text-center">
                    {currentStroke} pt
                  </span>
                  <button
                    type="button"
                    onClick={() => handleChangeStrokeWidth(0.5)}
                    className="rounded p-0.5 text-slate-600 hover:bg-white hover:text-slate-900"
                    aria-label="Strichstärke erhöhen"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                {showFillToggle && (
                  <>
                    <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={handleToggleFilled}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        currentFilled
                          ? 'bg-blue-700 text-white'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                      title={currentFilled ? 'Nur Umriss zeichnen' : 'Form halbtransparent füllen'}
                    >
                      <PaintBucket className="h-3 w-3" />
                      <span>{currentFilled ? 'Gefüllt' : 'Umriss'}</span>
                    </button>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Haupt-Arbeitsbereich füllt den gesamten verfügbaren Bildschirmplatz */}
      <div
        ref={splitContainerRef}
        className="relative flex flex-1 min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
      >
        {splitEnabled && (
          <>
            <div
              style={{ width: `${splitRatio * 100}%` }}
              className="h-full shrink-0 border-r border-slate-200 overflow-hidden"
            >
              <CompanionEditorPane
                pagesHtml={companionPagesHtml}
                projectLoadVersion={projectLoadVersion}
                lineHeight={companionLineHeight}
                onLineHeightChange={setCompanionLineHeight}
                onPageHtmlChange={handlePageHtmlChange}
                scrollContainerRef={leftScrollRef}
                onUserActivity={handleLeftUserActivity}
                onLeftScrollChanged={scheduleArrowUpdate}
                onStartArrowDrag={handleStartArrowDrag}
                onEditorReady={(api) => {
                  editorApiRef.current = api;
                  scheduleArrowUpdate();
                }}
              />
            </div>

            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={startDividerResize}
              title="Trennlinie verschieben"
              className="w-2 shrink-0 cursor-col-resize bg-slate-200 hover:bg-blue-500 transition-colors flex items-center justify-center"
            >
              <div className="h-8 w-0.5 rounded bg-slate-400" />
            </div>
          </>
        )}

        {/* Rechtes PDF-Dokument */}
        <div
          ref={rightScrollRef}
          onScroll={handleRightPaneScroll}
          onWheel={() => {
            pauseSyncUntilRef.current = 0;
          }}
          onTouchMove={() => {
            pauseSyncUntilRef.current = 0;
          }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) pauseSyncUntilRef.current = 0;
          }}
          className="flex-1 overflow-auto p-4 sm:p-5 space-y-6"
        >
          {Array.from({ length: pdfDoc.numPages }, (_, idx) => (
            <PdfEditPageCanvas
              key={`${projectLoadVersion}-${idx}`}
              pdfDoc={pdfDoc}
              pageIndex={idx}
              zoom={zoom}
              activeToolMode={activeToolMode}
              toolColor={toolColor}
              toolStrokeWidth={toolStrokeWidth}
              toolFilled={toolFilled}
              annotations={annotations}
              activeAnnotId={activeAnnotId}
              onSelectAnnot={setActiveAnnotId}
              onAddAnnotAt={handleAddAnnotAt}
              onUpdateAnnot={handleUpdateAnnot}
              onDeleteAnnot={handleDeleteAnnot}
              shapes={shapes}
              activeShapeId={activeShapeId}
              onSelectShape={setActiveShapeId}
              onAddShape={handleAddShape}
              onUpdateShape={handleUpdateShape}
              onDeleteShape={handleDeleteShape}
              onDuplicateShape={handleDuplicateShape}
              onPageRendered={scheduleArrowUpdate}
              pageContainerRef={(el) => {
                if (el) pageOriginRefs.current.set(idx, el);
                else pageOriginRefs.current.delete(idx);
              }}
            />
          ))}
        </div>

        {/* Gemeinsames SVG-Overlay für Bézier-Verbindungspfeile + blaue Startpunkte */}
        {splitEnabled && (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full z-30"
          >
            <defs>
              <marker
                id="lokalpdf-arrowhead"
                markerWidth="8"
                markerHeight="8"
                refX="6"
                refY="4"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="#1d4ed8" />
              </marker>
              <clipPath id="lokalpdf-arrow-clip">
                {/* Rechter PDF-Bereich + Trennbalken über gesamte Höhe */}
                <rect
                  x={Math.max(0, arrowClipBounds.leftPaneRight - 2)}
                  y={0}
                  width={Math.max(0, arrowClipBounds.containerW - arrowClipBounds.leftPaneRight + 4)}
                  height={Math.max(0, arrowClipBounds.containerH)}
                />
                {/* Linker Begleitdokument-Scrollbereich unterhalb der Formatierungsleiste */}
                <rect
                  x={0}
                  y={arrowClipBounds.leftPaneTop}
                  width={Math.max(0, arrowClipBounds.leftPaneRight)}
                  height={Math.max(0, arrowClipBounds.containerH - arrowClipBounds.leftPaneTop)}
                />
              </clipPath>
            </defs>

            {renderedArrows.map((arrow) => {
              const dx = Math.max(40, Math.abs(arrow.x2 - arrow.x1) * 0.45);
              const d = `M ${arrow.x1} ${arrow.y1} C ${arrow.x1 + dx} ${arrow.y1}, ${
                arrow.x2 - dx
              } ${arrow.y2}, ${arrow.x2} ${arrow.y2}`;
              const isSelected = selectedArrowId === arrow.id;

              return (
                <g key={arrow.id} className="group/arrow">
                  {/* Sichtbare Kurve & Pfeilspitze bleiben beim Wegscrollen sauber im Viewport sichtbar */}
                  {arrow.curveVisible && (
                    <g clipPath="url(#lokalpdf-arrow-clip)">
                      <path
                        d={d}
                        fill="none"
                        stroke={arrow.color}
                        strokeWidth={isSelected ? 2.6 : 2}
                        markerEnd="url(#lokalpdf-arrowhead)"
                        opacity={isSelected ? 1 : 0.85}
                      />
                    </g>
                  )}

                  {/* Kleiner blauer Startpunkt links (sichtbar solange Zeile im Viewport) */}
                  {arrow.startVisible && (
                    <g data-pdf-arrow-ui>
                      <g
                        className="pointer-events-auto cursor-pointer"
                        onClick={() =>
                          handleScrollToArrowTarget(arrow.targetPageIndex, arrow.targetYPercent)
                        }
                      >
                        <circle
                          cx={arrow.x1}
                          cy={arrow.y1}
                          r={4.5}
                          fill={arrow.color}
                          stroke="#ffffff"
                          strokeWidth={1.5}
                        />
                        <title>
                          Ziel auf PDF-Seite {arrow.targetPageIndex + 1} anzeigen
                        </title>
                      </g>

                      {!arrow.targetVisible && (
                        <g
                          className="pointer-events-auto cursor-pointer opacity-0 group-hover/arrow:opacity-100 transition-opacity"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            handleDeleteArrow(arrow.id);
                          }}
                        >
                          <circle
                            cx={arrow.x1 - 12}
                            cy={arrow.y1 - 10}
                            r={7}
                            fill="#dc2626"
                            stroke="#ffffff"
                            strokeWidth={1.5}
                          />
                          <path
                            d={`M ${arrow.x1 - 14.5} ${arrow.y1 - 12.5} L ${arrow.x1 - 9.5} ${arrow.y1 - 7.5} M ${arrow.x1 - 9.5} ${arrow.y1 - 12.5} L ${arrow.x1 - 14.5} ${arrow.y1 - 7.5}`}
                            stroke="#ffffff"
                            strokeWidth={1.5}
                            strokeLinecap="round"
                          />
                          <title>Verbindungspfeil entfernen</title>
                        </g>
                      )}
                    </g>
                  )}

                  {/* Ziel-Anfasser im PDF: per Drag verschiebbar + eigener Löschen-Button */}
                  {arrow.targetVisible && (
                    <g data-pdf-arrow-ui>
                      <g
                        className="pointer-events-auto cursor-move"
                        onPointerDown={(ev) => startArrowEndpointMove(ev, arrow.id)}
                      >
                        <circle
                          cx={arrow.x2}
                          cy={arrow.y2}
                          r={isSelected ? 8 : 7}
                          fill="#ffffff"
                          stroke={arrow.color}
                          strokeWidth={isSelected ? 2.2 : 1.6}
                        />
                        <circle cx={arrow.x2} cy={arrow.y2} r={2.2} fill={arrow.color} />
                        <title>Pfeilspitze ziehen zum Verschieben · Klicken für Löschen</title>
                      </g>

                      <g
                        className={`pointer-events-auto cursor-pointer transition-opacity ${
                          isSelected ? 'opacity-100' : 'opacity-0 group-hover/arrow:opacity-100'
                        }`}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          handleDeleteArrow(arrow.id);
                        }}
                      >
                        <circle
                          cx={arrow.x2 + 12}
                          cy={arrow.y2 - 12}
                          r={7.5}
                          fill="#dc2626"
                          stroke="#ffffff"
                          strokeWidth={1.5}
                        />
                        <path
                          d={`M ${arrow.x2 + 9.5} ${arrow.y2 - 14.5} L ${arrow.x2 + 14.5} ${arrow.y2 - 9.5} M ${arrow.x2 + 14.5} ${arrow.y2 - 14.5} L ${arrow.x2 + 9.5} ${arrow.y2 - 9.5}`}
                          stroke="#ffffff"
                          strokeWidth={1.6}
                          strokeLinecap="round"
                        />
                        <title>Verbindungspfeil entfernen</title>
                      </g>
                    </g>
                  )}
                </g>
              );
            })}

            {activeDragArrow && (
              <path
                d={`M ${activeDragArrow.x1} ${activeDragArrow.y1} C ${
                  activeDragArrow.x1 + 60
                } ${activeDragArrow.y1}, ${activeDragArrow.x2 - 60} ${activeDragArrow.y2}, ${
                  activeDragArrow.x2
                } ${activeDragArrow.y2}`}
                fill="none"
                stroke="#2563eb"
                strokeWidth={2}
                strokeDasharray="5 4"
                markerEnd="url(#lokalpdf-arrowhead)"
              />
            )}
          </svg>
        )}
      </div>

      {/* Dialog: Export mit oder ohne Begleitdokument */}
      {exportChoiceOpen && pdfBytes && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setExportChoiceOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Wie möchtest du das PDF exportieren?
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Du hast ein Begleitdokument erstellt. Wähle aus, ob es beim Export mit auf die
                  PDF-Seiten gedruckt werden soll.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportChoiceOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Abbrechen"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Kasten 1: Mit Begleitdokument & Pfeilen exportieren (inkl. Breiten-Auswahl & Live-Vorschau) */}
              {(() => {
                const matchedPdfWidthPt = Math.round(firstPageSizePt.widthPt);
                const sliderMaxPt = Math.max(720, Math.ceil(matchedPdfWidthPt / 10) * 10 + 120);
                const presets = [
                  { label: 'Schmal', value: 220 },
                  { label: 'Standard', value: 320 },
                  { label: 'Breit', value: 420 },
                  { label: 'Mit PDF-Seite bündig', value: matchedPdfWidthPt },
                ];

                return (
                  <div className="rounded-xl border-2 border-blue-600 bg-blue-50/70 p-4 space-y-3.5">
                    <div>
                      <div className="flex items-center gap-2 font-display text-sm font-semibold text-blue-950">
                        <Columns2 className="h-4 w-4 text-blue-700" />
                        <span>Mit Begleitdokument & Pfeilen exportieren</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                        Jede Seite wird nach links erweitert und zeigt das passende Begleitdokument
                        (wächst bei Bedarf nach unten mit), rechts das PDF samt Randnotizen sowie
                        alle Verbindungspfeile.
                      </p>
                    </div>

                    {/* Auswahlmöglichkeiten + gleichzeitiger Slider für die Breite */}
                    <div className="rounded-lg border border-blue-200/80 bg-white/85 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="companion-width-range"
                          className="text-xs font-semibold text-slate-800"
                        >
                          Breite des Begleitdokuments (linker Rand)
                        </label>
                        <span className="font-mono tabular-nums text-xs font-semibold text-blue-700">
                          {companionWidthPt} pt ({(companionWidthPt * 0.035278).toFixed(1)} cm)
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {presets.map((preset) => {
                          const isSelected = companionWidthPt === preset.value;
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => setCompanionWidthPt(preset.value)}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                isSelected
                                  ? 'border-blue-700 bg-blue-700 text-white shadow-2xs'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {preset.label} ({preset.value} pt)
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">180 pt</span>
                        <input
                          id="companion-width-range"
                          type="range"
                          min={180}
                          max={sliderMaxPt}
                          step={1}
                          value={Math.min(sliderMaxPt, Math.max(180, companionWidthPt))}
                          onChange={(e) => setCompanionWidthPt(Number(e.target.value))}
                          className="w-full accent-blue-700 cursor-pointer"
                        />
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          {sliderMaxPt} pt
                        </span>
                      </div>
                    </div>

                    {/* Live-Vorschau als echtes gerendertes Bild der Export-Seite */}
                    <CompanionExportPreview
                      pdfBytes={pdfBytes}
                      companionWidthPt={companionWidthPt}
                      pdfPageWidthPt={firstPageSizePt.widthPt}
                      companionPagesHtml={companionPagesHtml}
                      companionLineHeight={companionLineHeight}
                      annotations={annotations}
                      shapes={shapes}
                      arrows={arrows}
                    />

                    <button
                      type="button"
                      onClick={() => executePdfExport(true)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-blue-800 transition-colors shadow-xs"
                    >
                      <Download className="h-4 w-4" />
                      <span>Mit Begleitdokument & Pfeilen exportieren</span>
                    </button>
                  </div>
                );
              })()}

              {/* Kasten 2: Ohne Begleitdokument */}
              <button
                type="button"
                onClick={() => executePdfExport(false)}
                className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
                  <FileText className="h-4 w-4 text-slate-600" />
                  <span>Ohne Begleitdokument (nur PDF + Randnotizen)</span>
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Exportiert ausschließlich die PDF-Seiten inklusive deiner Klick-Textfelder,
                  Markierungen und automatischer Seitenverbreiterung.
                </p>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Lokal gespeicherte IndexedDB-Projekte */}
      {savedProjectsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setSavedProjectsModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Lokal gespeicherte Projekte (IndexedDB)
              </h3>
              <button
                type="button"
                onClick={() => setSavedProjectsModal(false)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Schließen
              </button>
            </div>

            {savedProjects.length === 0 ? (
              <p className="text-sm text-slate-600 py-4 text-center">
                Noch keine Projekte lokal gespeichert. Sobald du ein PDF bearbeitest, wird es automatisch hier gesichert.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {savedProjects.map((proj) => (
                  <li key={proj.id} className="flex items-center justify-between gap-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => loadSavedProject(proj)}
                      className="text-left flex-1 min-w-0 hover:text-blue-700"
                    >
                      <span className="block truncate text-sm font-semibold text-slate-900">
                        {proj.pdfFileName}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {proj.annotations.length} Notizen · {proj.arrows.length} Pfeile ·{' '}
                        {new Date(proj.updatedAt).toLocaleString('de-DE')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteProjectFromIndexedDb(proj.id);
                        setSavedProjects((prev) => prev.filter((p) => p.id !== proj.id));
                      }}
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      title="Projekt löschen"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
