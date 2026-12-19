import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  BookMarked,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  FileText,
  FolderOpen,
  HelpCircle,
  Loader2,
  Moon,
  MousePointer2,
  NotebookPen,
  PanelLeft,
  PanelRight,
  Pin,
  Save,
  Sun,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { TOOLS_CATALOG } from '../../data/toolsCatalog';
import { usePrivacyEngine } from '../../context/PrivacyEngineContext';
import type {
  CompanionArrowLink,
  PdfNotesHighlight,
  PdfNotesMetadata,
  PdfNotesOutlineItem,
  PdfNotesProjectData,
  PdfNotesReaderTheme,
  PdfNotesSemanticColorId,
  PdfNotesSidebarTab,
  PdfNotesSnapshot,
} from '../../types/tools';
import { ToolHeader } from '../common/ToolHeader';
import { FileDropZone } from '../common/FileDropZone';
import { loadPdfDocument } from '../../utils/pdfJsHelper';
import { downloadBlob, downloadBytes, stripExtension } from '../../utils/download';
import {
  deleteNotesProjectFromIndexedDb,
  listNotesProjectsFromIndexedDb,
  parseNotesProjectFromJsonFile,
  saveNotesProjectToIndexedDb,
  serializeNotesProjectToJsonBlob,
} from '../../utils/notesStorage';
import { extractPdfInitialMetadata, extractPdfOutline } from './PdfOutlineExtractor';
import { NotesSidebarHub } from './NotesSidebarHub';
import {
  NotesLazyPdfReader,
  type NotesLazyPdfReaderHandle,
  type PdfNotesInteractionMode,
} from './NotesLazyPdfReader';
import { NotesMetadataModal } from './NotesMetadataModal';
import {
  NotesRichEditorPane,
  type DeepLinkJumpPayload,
  type NotesRichEditorHandle,
  type NotesStartArrowDragInfo,
} from './NotesRichEditorPane';
import {
  extractHashtagsFromHtml,
  extractLinkedHighlightIdsFromHtml,
  mergeLegacyPageNotesIntoDocument,
} from './notesEditorHelpers';
import {
  buildPdfTextIndex,
  runCombinedNotesSearch,
  type IndexedPdfPage,
  type NotesSearchResult,
  type NotesSearchSource,
} from './notesSearch';
import { buildMarkdownExport } from './notesMarkdownExport';
import { exportNotesPdfBytes } from './notesPdfExport';
import { getSemanticColorPreset, SEMANTIC_COLOR_PRESETS } from './constants';
import {
  detectBookSpreads,
  splitBookSpreadsPdfBytes,
  type SpreadDetectionResult,
} from './bookSpreadSplitter';
import {
  buildOffsetPageLabels,
  extractPrintedPageLabels,
  findPageIndexByLabel,
  formatPageLabel,
  formatPageRef,
  type PageLabelSource,
} from './pageLabels';

const EMPTY_METADATA: PdfNotesMetadata = {
  title: '',
  authors: '',
  year: '',
  doiOrSource: '',
  publisherOrJournal: '',
};

function formatCitation(
  pageIndex: number,
  metadata: PdfNotesMetadata,
  pageLabels?: string[]
): string {
  const shortAuthor = metadata.authors.split(',')[0]?.split(';')[0]?.trim();
  const ref = formatPageRef(pageIndex, pageLabels);
  return shortAuthor
    ? `(${shortAuthor}${metadata.year ? ` ${metadata.year}` : ''}, ${ref})`
    : `(${ref})`;
}

export const PdfNotesWorkspace: React.FC = () => {
  const tool = TOOLS_CATALOG.find((t) => t.id === 'notes')!;
  const { setActiveEngine, addProcessedBytes, setUnderTheHoodToolId } = usePrivacyEngine();

  // Dokument- & Projektstatus
  const [projectId, setProjectId] = useState<string>(() => crypto.randomUUID());
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Wissenschaftliche Daten
  const [metadata, setMetadata] = useState<PdfNotesMetadata>(EMPTY_METADATA);
  const [outline, setOutline] = useState<PdfNotesOutlineItem[]>([]);
  const [highlights, setHighlights] = useState<PdfNotesHighlight[]>([]);
  const [snapshots, setSnapshots] = useState<PdfNotesSnapshot[]>([]);
  const [customColorLabels, setCustomColorLabels] = useState<
    Partial<Record<PdfNotesSemanticColorId, string>>
  >({});
  const [documentHtml, setDocumentHtml] = useState('');
  const [arrows, setArrows] = useState<CompanionArrowLink[]>([]);
  const [arrowsEnabled, setArrowsEnabled] = useState(false);
  const [projectLoadVersion, setProjectLoadVersion] = useState(0);
  // Gedruckte Buch-Seitenzahlen & automatische Doppelseiten-Teilung
  const [pageLabels, setPageLabels] = useState<string[]>([]);
  const [pageLabelSource, setPageLabelSource] = useState<PageLabelSource>('index');
  const [pageNumberOffset, setPageNumberOffset] = useState<number>(0);
  const [detectedPageLabels, setDetectedPageLabels] = useState<string[]>([]);
  const [detectedPageLabelSource, setDetectedPageLabelSource] = useState<PageLabelSource>('index');
  const [detectedPageOffset, setDetectedPageOffset] = useState<number>(0);
  const [spreadsSplit, setSpreadsSplit] = useState(false);
  const [originalPdfBytes, setOriginalPdfBytes] = useState<Uint8Array | null>(null);
  const [lastSpreadDetection, setLastSpreadDetection] = useState<SpreadDetectionResult | null>(null);

  // Live-Pfeil-Zeichnung (optional)
  const [dragArrowPreview, setDragArrowPreview] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [arrowCoords, setArrowCoords] = useState<
    { id: string; x1: number; y1: number; x2: number; y2: number; color: string }[]
  >([]);
  const [arrowTick, setArrowTick] = useState(0);

  // Reader- & Werkzeugsteuerung (Phase 2)
  const [scale, setScale] = useState(1.15);
  const [readerTheme, setReaderTheme] = useState<PdfNotesReaderTheme>('light');
  const [interactionMode, setInteractionMode] = useState<PdfNotesInteractionMode>('select');
  const [defaultColorId, setDefaultColorId] = useState<PdfNotesSemanticColorId>('yellow');
  const [pinnedPageIndex, setPinnedPageIndex] = useState<number | null>(null);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [pageInput, setPageInput] = useState('1');

  // 3-Spalten-Layout: Sichtbarkeit & Größen (responsive + drag-resizable)
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(276);
  const [rightWidth, setRightWidth] = useState(430);
  const [sidebarTab, setSidebarTab] = useState<PdfNotesSidebarTab>('outline');
  const [colorFilter, setColorFilter] = useState<PdfNotesSemanticColorId | 'all'>('all');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSourceFilter, setSearchSourceFilter] = useState<NotesSearchSource>('all');
  const [pdfTextIndex, setPdfTextIndex] = useState<IndexedPdfPage[]>([]);
  const [isIndexingPdf, setIsIndexingPdf] = useState(false);
  const [indexProgress, setIndexProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [pdfIndexed, setPdfIndexed] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Modals & Popovers
  const [metadataModalOpen, setMetadataModalOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [savedProjects, setSavedProjects] = useState<PdfNotesProjectData[]>([]);
  const [saveFeedback, setSaveFeedback] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const readerRef = useRef<NotesLazyPdfReaderHandle | null>(null);
  const editorRef = useRef<NotesRichEditorHandle | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const indexCancelRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2200);
  }, []);

  useEffect(() => {
    setActiveEngine('pdfjs-dist');
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [setActiveEngine]);

  // Globales Farbschema (Hell / Sepia / Dunkel) nur solange der Nutzer in PDF Notes ist
  useEffect(() => {
    const root = document.documentElement;
    if (readerTheme === 'light') {
      delete root.dataset.notesTheme;
    } else {
      root.dataset.notesTheme = readerTheme;
    }
    return () => {
      delete root.dataset.notesTheme;
    };
  }, [readerTheme]);

  useEffect(() => {
    setPageInput(formatPageLabel(currentPageIndex, pageLabels));
  }, [currentPageIndex, pageLabels]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [exportMenuOpen]);

  const openPdfFromBytes = useCallback(
    async (
      bytes: Uint8Array,
      fileName: string,
      restored?: PdfNotesProjectData,
      options?: { skipAutoSpreadSplit?: boolean; originalBytesForToggle?: Uint8Array | null }
    ) => {
      setIsLoadingPdf(true);
      setErrorMsg(null);
      try {
        let activeBytes = bytes;
        let didSplitSpreads = Boolean(restored?.spreadsSplit);
        let keptOriginalBytes: Uint8Array | null =
          options?.originalBytesForToggle ?? null;
        let doc = await loadPdfDocument(activeBytes);
        let detection: SpreadDetectionResult | null = null;

        // Automatische Erkennung & Teilung von Buch-Doppelseiten (nur beim frischen Öffnen)
        if (!restored && !options?.skipAutoSpreadSplit) {
          detection = await detectBookSpreads(doc);
          if (detection.hasSpreads) {
            const origCount = doc.numPages;
            const splitBytes = await splitBookSpreadsPdfBytes(
              activeBytes,
              detection.spreadFlags
            );
            keptOriginalBytes = activeBytes;
            activeBytes = splitBytes;
            didSplitSpreads = true;
            doc = await loadPdfDocument(activeBytes);
            showToast(
              `Doppelseiten automatisch geteilt (${origCount} → ${doc.numPages} Einzelseiten)`
            );
          }
        }

        const [extractedOutline, extractedMeta, detectedLabels] = await Promise.all([
          extractPdfOutline(doc),
          restored ? Promise.resolve(restored.metadata) : extractPdfInitialMetadata(doc),
          extractPrintedPageLabels(doc),
        ]);

        setDetectedPageLabels(detectedLabels.labels);
        setDetectedPageLabelSource(detectedLabels.source);
        setDetectedPageOffset(detectedLabels.detectedOffset);
        setOriginalPdfBytes(keptOriginalBytes);
        setSpreadsSplit(didSplitSpreads);
        setLastSpreadDetection(detection);

        if (restored?.pageLabels && restored.pageLabels.length === doc.numPages) {
          setPageLabels(restored.pageLabels);
          setPageLabelSource('manual');
          setPageNumberOffset(restored.pageNumberOffset ?? 0);
        } else {
          setPageLabels(detectedLabels.labels);
          setPageLabelSource(detectedLabels.source);
          setPageNumberOffset(detectedLabels.detectedOffset);
        }

        setPdfBytes(activeBytes);
        setPdfFileName(fileName);
        setPdfDoc(doc);
        setOutline(extractedOutline);
        setPinnedPageIndex(null);
        setInteractionMode('select');
        setMetadata(
          restored
            ? restored.metadata
            : {
                ...extractedMeta,
                title: extractedMeta.title || stripExtension(fileName),
              }
        );

        if (restored) {
          const activeLabels =
            restored.pageLabels && restored.pageLabels.length === doc.numPages
              ? restored.pageLabels
              : detectedLabels.labels;
          setProjectId(restored.id);
          setHighlights(restored.highlights);
          setSnapshots(restored.snapshots);
          setCustomColorLabels(restored.customColorLabels || {});
          const mergedHtml = mergeLegacyPageNotesIntoDocument(
            restored.documentHtml,
            restored.pageNotesHtml,
            activeLabels
          );
          setDocumentHtml(mergedHtml);
          setReaderTheme(restored.readerTheme);
          const loadedArrows = Array.isArray(restored.arrows) ? restored.arrows : [];
          setArrows(loadedArrows);
          if (loadedArrows.length > 0) {
            setArrowsEnabled(true);
          }
          const startPage = Math.max(0, Math.min(doc.numPages - 1, restored.lastPageIndex || 0));
          setCurrentPageIndex(startPage);
          window.setTimeout(() => readerRef.current?.jumpToPage(startPage, false), 150);
        } else {
          setProjectId(crypto.randomUUID());
          setHighlights([]);
          setSnapshots([]);
          setCustomColorLabels({});
          setDocumentHtml('');
          setArrows([]);
          setArrowsEnabled(false);
          setCurrentPageIndex(0);
        }
        indexCancelRef.current = true;
        setPdfTextIndex([]);
        setPdfIndexed(false);
        setIsIndexingPdf(false);
        setIndexProgress(null);
        setProjectLoadVersion((v) => v + 1);

        addProcessedBytes(activeBytes.byteLength);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? `PDF konnte nicht geladen werden: ${err.message}`
            : 'Die ausgewählte Datei konnte nicht als PDF geöffnet werden.'
        );
      } finally {
        setIsLoadingPdf(false);
      }
    },
    [addProcessedBytes, showToast]
  );

  const handleFilesSelected = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    await openPdfFromBytes(new Uint8Array(buffer), file.name);
  };

  const buildCurrentProject = (): PdfNotesProjectData | null => {
    if (!pdfBytes) return null;
    const copy = new Uint8Array(pdfBytes.byteLength);
    copy.set(pdfBytes);
    return {
      version: 1,
      projectKind: 'pdf-notes',
      id: projectId,
      name: metadata.title.trim() || stripExtension(pdfFileName) || 'PDF-Notes-Projekt',
      updatedAt: Date.now(),
      pdfFileName,
      pdfBytes: copy.buffer,
      metadata,
      notesMode: 'document',
      readerTheme,
      documentHtml,
      pageNotesHtml: [],
      highlights,
      snapshots,
      arrows,
      customColorLabels:
        Object.keys(customColorLabels).length > 0 ? customColorLabels : undefined,
      lastPageIndex: currentPageIndex,
      pageLabels: pageLabels.length > 0 ? pageLabels : undefined,
      pageNumberOffset,
      spreadsSplit,
    };
  };

  const handleSaveIndexedDb = async () => {
    const proj = buildCurrentProject();
    if (!proj) return;
    await saveNotesProjectToIndexedDb(proj);
    setSaveFeedback(true);
    window.setTimeout(() => setSaveFeedback(false), 1800);
  };

  const handleExportProjectJson = () => {
    const proj = buildCurrentProject();
    if (!proj) return;
    const blob = serializeNotesProjectToJsonBlob(proj);
    downloadBlob(blob, `${stripExtension(pdfFileName)}.lokalpdf-notes.json`);
  };

  const openSavedProjects = async () => {
    const list = await listNotesProjectsFromIndexedDb();
    setSavedProjects(list);
    setProjectsModalOpen(true);
  };

  const handleLoadProjectFile = async (file: File) => {
    try {
      const proj = await parseNotesProjectFromJsonFile(file);
      await openPdfFromBytes(new Uint8Array(proj.pdfBytes), proj.pdfFileName, proj);
      setProjectsModalOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Projektdatei konnte nicht gelesen werden.'
      );
    }
  };

  // Zitat als strukturierten Blockquote inkl. Deep-Link-Pill in TipTap einfügen
  const handleQuoteHighlight = useCallback(
    (hl: PdfNotesHighlight) => {
      setRightOpen(true);
      const cite = formatCitation(hl.pageIndex, metadata, pageLabels);
      const roleLabel =
        customColorLabels?.[hl.colorId] || getSemanticColorPreset(hl.colorId).defaultLabel;
      window.setTimeout(() => {
        editorRef.current?.insertQuote(hl, cite, roleLabel);
      }, 30);
      showToast(`Zitat von ${formatPageRef(hl.pageIndex, pageLabels)} eingefügt`);
    },
    [metadata, customColorLabels, pageLabels, showToast]
  );

  const handleCreateHighlight = useCallback(
    (hl: PdfNotesHighlight, sendAsQuote: boolean) => {
      setHighlights((prev) => [...prev, hl]);
      if (sendAsQuote) {
        setRightOpen(true);
        const cite = formatCitation(hl.pageIndex, metadata, pageLabels);
        const roleLabel =
          customColorLabels?.[hl.colorId] || getSemanticColorPreset(hl.colorId).defaultLabel;
        window.setTimeout(() => {
          editorRef.current?.insertQuote(hl, cite, roleLabel);
        }, 30);
        showToast(
          `Markiert & als Zitat (${formatPageRef(hl.pageIndex, pageLabels)}) übernommen`
        );
      } else {
        showToast(`Textstelle auf ${formatPageRef(hl.pageIndex, pageLabels)} markiert`);
      }
    },
    [metadata, customColorLabels, pageLabels, showToast]
  );

  const handleUpdateHighlight = useCallback(
    (id: string, patch: Partial<PdfNotesHighlight>) => {
      setHighlights((prev) => prev.map((h) => (h.id === id ? { ...h, ...patch } : h)));
    },
    []
  );

  const handleDeleteHighlight = useCallback(
    (id: string) => {
      setHighlights((prev) => prev.filter((h) => h.id !== id));
      showToast('Markierung entfernt');
    },
    [showToast]
  );

  const handleCreateSnapshot = useCallback(
    (snap: PdfNotesSnapshot) => {
      setSnapshots((prev) => [...prev, snap]);
      setRightOpen(true);
      window.setTimeout(() => {
        editorRef.current?.insertSnapshot(snap);
      }, 30);
      setInteractionMode('select');
      setSidebarTab('annotations');
      showToast(`Snapshot von ${formatPageRef(snap.pageIndex, pageLabels)} eingebettet`);
    },
    [pageLabels, showToast]
  );

  const handleApplyBookPageOffset = useCallback(
    (anchorPageIndex: number, printedNumber: number) => {
      if (!pdfDoc) return;
      const { labels, offset } = buildOffsetPageLabels(
        pdfDoc.numPages,
        anchorPageIndex,
        printedNumber
      );
      setPageLabels(labels);
      setPageLabelSource('manual');
      setPageNumberOffset(offset);
      editorRef.current?.syncDeepLinkLabels(labels);
      showToast(`Buch-Seitenzahlen angepasst (PDF-S. ${anchorPageIndex + 1} = S. ${printedNumber})`);
    },
    [pdfDoc, showToast]
  );

  const handleResetPageLabels = useCallback(() => {
    setPageLabels(detectedPageLabels);
    setPageLabelSource(detectedPageLabelSource);
    setPageNumberOffset(detectedPageOffset);
    editorRef.current?.syncDeepLinkLabels(detectedPageLabels);
    showToast('Erkannte Seitenzahlen wiederhergestellt');
  }, [detectedPageLabels, detectedPageLabelSource, detectedPageOffset, showToast]);

  const handleToggleSplitSpreads = useCallback(async () => {
    if (!originalPdfBytes) return;
    if (spreadsSplit) {
      await openPdfFromBytes(originalPdfBytes, pdfFileName, undefined, {
        skipAutoSpreadSplit: true,
        originalBytesForToggle: originalPdfBytes,
      });
      showToast('Originale Doppelseiten wiederhergestellt');
    } else if (lastSpreadDetection?.hasSpreads) {
      await openPdfFromBytes(originalPdfBytes, pdfFileName);
    }
  }, [originalPdfBytes, spreadsSplit, openPdfFromBytes, pdfFileName, lastSpreadDetection, showToast]);

  const handleDeleteSnapshot = useCallback(
    (id: string) => {
      setSnapshots((prev) => prev.filter((s) => s.id !== id));
      showToast('Snapshot entfernt');
    },
    [showToast]
  );

  const handleUpdateColorLabel = useCallback(
    (colorId: PdfNotesSemanticColorId, label: string) => {
      setCustomColorLabels((prev) => ({ ...prev, [colorId]: label }));
    },
    []
  );

  const handleJumpToDeepLink = useCallback(
    (payload: DeepLinkJumpPayload) => {
      if (payload.highlightId) {
        const hl = highlights.find((h) => h.id === payload.highlightId);
        if (hl) {
          readerRef.current?.jumpToHighlight(hl);
          return;
        }
      }
      readerRef.current?.jumpToPage(payload.pageIndex, true);
    },
    [highlights]
  );

  const handleJumpToNoteForHighlight = useCallback(
    (highlightId: string) => {
      setRightOpen(true);
      window.setTimeout(() => {
        const found = editorRef.current?.scrollToHighlightLink(highlightId);
        if (!found) {
          showToast('Diese Markierung ist im Notizdokument nicht verlinkt');
        }
      }, 60);
    },
    [showToast]
  );

  // Pfeil aus Notiz-Anker auf eine PDF-Stelle ziehen
  const handleStartArrowDrag = useCallback((info: NotesStartArrowDragInfo) => {
    const ws = workspaceRef.current;
    if (!ws) return;
    const wsRect = ws.getBoundingClientRect();
    const x1 = info.startClientX - wsRect.left;
    const y1 = info.startClientY - wsRect.top;
    setDragArrowPreview({ x1, y1, x2: x1, y2: y1 });

    const onMove = (ev: PointerEvent) => {
      setDragArrowPreview({
        x1,
        y1,
        x2: ev.clientX - wsRect.left,
        y2: ev.clientY - wsRect.top,
      });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDragArrowPreview(null);

      const els = document.elementsFromPoint(ev.clientX, ev.clientY);
      const pageEl = els.find(
        (el) => el instanceof HTMLElement && el.hasAttribute('data-notes-page')
      ) as HTMLElement | undefined;
      if (!pageEl) return;

      const pageIndex = Number(pageEl.dataset.notesPage);
      if (!Number.isFinite(pageIndex)) return;
      const pr = pageEl.getBoundingClientRect();
      const xPercent = Math.max(0.01, Math.min(0.99, (ev.clientX - pr.left) / pr.width));
      const yPercent = Math.max(0.01, Math.min(0.99, (ev.clientY - pr.top) / pr.height));

      info.applyAnchorMark();
      const newArrow: CompanionArrowLink = {
        id: `narr_${crypto.randomUUID().slice(0, 8)}`,
        anchorId: info.anchorId,
        anchorText: info.anchorText,
        target: { pageIndex, xPercent, yPercent },
        color: '#2563eb',
      };
      setArrows((prev) => [...prev, newArrow]);
      setArrowTick((t) => t + 1);
      showToast('Verbindungspfeil gesetzt');
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, [showToast]);

  // SVG-Pfeilkoordinaten aktualisieren
  useEffect(() => {
    if (!arrowsEnabled || arrows.length === 0 || !rightOpen) {
      setArrowCoords([]);
      return;
    }
    const ws = workspaceRef.current;
    if (!ws) return;
    const wsRect = ws.getBoundingClientRect();

    const nextCoords: { id: string; x1: number; y1: number; x2: number; y2: number; color: string }[] = [];
    for (const arr of arrows) {
      if (arr.target.pageIndex !== currentPageIndex) continue;
      const anchorEl = editorRef.current?.getAnchorElement(arr.anchorId);
      const pageEl = ws.querySelector(
        `[data-notes-page="${arr.target.pageIndex}"]`
      ) as HTMLElement | null;
      if (!anchorEl || !pageEl) continue;

      const ar = anchorEl.getBoundingClientRect();
      const pr = pageEl.getBoundingClientRect();
      nextCoords.push({
        id: arr.id,
        x1: ar.left - wsRect.left,
        y1: ar.top + ar.height / 2 - wsRect.top,
        x2: pr.left + arr.target.xPercent * pr.width - wsRect.left,
        y2: pr.top + arr.target.yPercent * pr.height - wsRect.top,
        color: arr.color,
      });
    }
    setArrowCoords(nextCoords);
  }, [arrowsEnabled, arrows, rightOpen, currentPageIndex, leftWidth, rightWidth, scale, arrowTick, leftOpen]);

  // Alle bekannten #Tags (aus Markierungen, Snapshots & Notizen) für Auto-Vervollständigung
  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const h of highlights) for (const t of h.tags) set.add(t);
    for (const s of snapshots) for (const t of s.tags) set.add(t);
    for (const t of extractHashtagsFromHtml(documentHtml)) set.add(t);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'de'));
  }, [highlights, snapshots, documentHtml]);

  // Alle im Notizdokument verlinkten highlightIds (für bidirektionales Springen)
  const linkedHighlightIds = useMemo(() => {
    const combined = new Set<string>();
    extractLinkedHighlightIdsFromHtml(documentHtml).forEach((id) => combined.add(id));
    return combined;
  }, [documentHtml]);

  // Lokalen PDF-Volltext-Index aufbauen (lazy beim Öffnen des Suche-Tabs oder Klick)
  const triggerIndexPdf = useCallback(async () => {
    if (!pdfDoc || isIndexingPdf || pdfIndexed) return;
    indexCancelRef.current = false;
    setIsIndexingPdf(true);
    setIndexProgress({ current: 0, total: pdfDoc.numPages });
    try {
      const pages = await buildPdfTextIndex(
        pdfDoc,
        (current, total) => setIndexProgress({ current, total }),
        () => indexCancelRef.current
      );
      if (!indexCancelRef.current) {
        setPdfTextIndex(pages);
        setPdfIndexed(true);
      }
    } finally {
      setIsIndexingPdf(false);
    }
  }, [pdfDoc, isIndexingPdf, pdfIndexed]);

  useEffect(() => {
    if (sidebarTab === 'search' && pdfDoc && !pdfIndexed && !isIndexingPdf) {
      triggerIndexPdf();
    }
  }, [sidebarTab, pdfDoc, pdfIndexed, isIndexingPdf, triggerIndexPdf]);

  const searchResults = useMemo(
    () =>
      runCombinedNotesSearch({
        query: searchQuery,
        sourceFilter: searchSourceFilter,
        pdfPages: pdfTextIndex,
        highlights,
        snapshots,
        documentHtml,
        pageNotesHtml: [],
        pageLabels,
      }),
    [
      searchQuery,
      searchSourceFilter,
      pdfTextIndex,
      highlights,
      snapshots,
      documentHtml,
      pageLabels,
    ]
  );

  const handleSelectSearchResult = useCallback(
    (res: NotesSearchResult) => {
      if (res.source === 'tags' && res.tag) {
        setTagFilter(res.tag);
        setColorFilter('all');
        setSidebarTab('annotations');
        return;
      }
      if (res.source === 'highlights' && res.highlightId) {
        const hl = highlights.find((h) => h.id === res.highlightId);
        if (hl) {
          readerRef.current?.jumpToHighlight(hl);
          return;
        }
      }
      if (res.source === 'notes') {
        setRightOpen(true);
        if (typeof res.pageIndex === 'number') {
          readerRef.current?.jumpToPage(res.pageIndex, true);
        }
        return;
      }
      if (typeof res.pageIndex === 'number') {
        readerRef.current?.jumpToPage(res.pageIndex, true);
      }
    },
    [highlights]
  );

  // Markdown-Export (.md)
  const handleExportMarkdown = useCallback(
    (includeInlineImages: boolean) => {
      if (!pdfFileName) return;
      const md = buildMarkdownExport(
        {
          pdfFileName,
          metadata,
          documentHtml,
          pageNotesHtml: [],
          highlights,
          snapshots,
          customColorLabels,
          pageLabels,
        },
        { includeInlineImages }
      );
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const suffix = includeInlineImages ? '_Exzerpt_mit_Snapshots.md' : '_Exzerpt.md';
      downloadBlob(blob, `${stripExtension(pdfFileName)}${suffix}`);
      setExportMenuOpen(false);
      showToast('Markdown-Export heruntergeladen');
    },
    [pdfFileName, metadata, documentHtml, highlights, snapshots, customColorLabels, pageLabels, showToast]
  );

  // Standardkonformer PDF-Export (.pdf)
  const handleExportAnnotatedPdf = useCallback(
    async (includeAppendix: boolean) => {
      if (!pdfBytes || isExporting) return;
      setIsExporting(true);
      setExportMenuOpen(false);
      try {
        const copy = new Uint8Array(pdfBytes.byteLength);
        copy.set(pdfBytes);
        const outBytes = await exportNotesPdfBytes(
          {
            pdfBytes: copy.buffer,
            pdfFileName,
            metadata,
            documentHtml,
            pageNotesHtml: [],
            highlights,
            snapshots,
            customColorLabels,
            pageLabels,
          },
          { includeAppendix }
        );
        const suffix = includeAppendix ? '_annotiert_mit_Anhang.pdf' : '_annotiert.pdf';
        downloadBytes(outBytes, `${stripExtension(pdfFileName)}${suffix}`, 'application/pdf');
        showToast(
          includeAppendix
            ? 'PDF inkl. Markierungen & Notiz-Anhang exportiert'
            : 'PDF mit Standard-Markierungen exportiert'
        );
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? `PDF-Export fehlgeschlagen: ${err.message}`
            : 'PDF-Export fehlgeschlagen.'
        );
      } finally {
        setIsExporting(false);
      }
    },
    [
      pdfBytes,
      isExporting,
      pdfFileName,
      metadata,
      documentHtml,
      highlights,
      snapshots,
      customColorLabels,
      pageLabels,
      showToast,
    ]
  );

  // Drag-Resize für linke und rechte Spalte
  const startResize = (side: 'left' | 'right', e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = side === 'left' ? leftWidth : rightWidth;
    const containerW = workspaceRef.current?.clientWidth || window.innerWidth;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (side === 'left') {
        const next = Math.max(210, Math.min(440, startW + dx));
        setLeftWidth(next);
      } else {
        const maxRight = Math.max(300, Math.min(720, containerW - 360));
        const next = Math.max(280, Math.min(maxRight, startW - dx));
        setRightWidth(next);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleJumpToPage = (pageIndex: number) => {
    readerRef.current?.jumpToPage(pageIndex, true);
  };

  const handleJumpToHighlight = (highlight: PdfNotesHighlight) => {
    readerRef.current?.jumpToHighlight(highlight);
  };

  const handlePageInputSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfDoc) return;
    const targetIdx = findPageIndexByLabel(pageInput, pageLabels, pdfDoc.numPages);
    if (targetIdx === null) {
      setPageInput(formatPageLabel(currentPageIndex, pageLabels));
      return;
    }
    handleJumpToPage(targetIdx);
  };

  const projectControls = (
    <>
      <button
        type="button"
        onClick={openSavedProjects}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        title="Gespeicherte PDF-Notes-Projekte öffnen"
      >
        <FolderOpen className="h-3.5 w-3.5" />
        <span className="hidden xl:inline">Projekte</span>
      </button>
      <label
        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
        title="Projektdatei (.lokalpdf-notes.json) laden"
      >
        <Upload className="h-3.5 w-3.5" />
        <span className="hidden xl:inline">Laden</span>
        <input
          type="file"
          accept=".json,.lokalpdf-notes.json,application/json"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) await handleLoadProjectFile(file);
            e.target.value = '';
          }}
        />
      </label>
    </>
  );

  // Startansicht ohne geladenes Dokument
  if (!pdfDoc) {
    return (
      <section className="mx-auto max-w-[1200px] px-4 sm:px-6 py-6 space-y-5">
        <ToolHeader
          tool={tool}
          rightSlot={<div className="flex items-center gap-2">{projectControls}</div>}
        />

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            {errorMsg}
          </div>
        )}

        <FileDropZone
          accept=".pdf"
          label="Wissenschaftliches PDF in PDF Notes öffnen"
          subLabel="Optimiert für lange Papers & Monographien (40–500 Seiten) · 100 % lokal im Browser"
          onFilesSelected={handleFilesSelected}
        />

        {isLoadingPdf && (
          <div className="flex items-center justify-center gap-2 text-sm text-slate-600 py-4">
            <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
            <span>PDF & Inhaltsverzeichnis werden lokal geladen…</span>
          </div>
        )}

        {projectsModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
            onClick={() => setProjectsModalOpen(false)}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Gespeicherte PDF-Notes-Projekte
                </h2>
                <button
                  type="button"
                  onClick={() => setProjectsModalOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {savedProjects.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Noch keine lokal gespeicherten PDF-Notes-Projekte vorhanden.
                </p>
              ) : (
                <ul className="space-y-2 max-h-80 overflow-y-auto">
                  {savedProjects.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          await openPdfFromBytes(new Uint8Array(p.pdfBytes), p.pdfFileName, p);
                          setProjectsModalOpen(false);
                        }}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="truncate text-sm font-semibold text-slate-900">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {p.pdfFileName} · {new Date(p.updatedAt).toLocaleString('de-DE')}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteNotesProjectFromIndexedDb(p.id);
                          setSavedProjects((prev) => prev.filter((item) => item.id !== p.id));
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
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
  }

  return (
    <section className="mx-auto flex w-full flex-1 min-h-0 max-w-[1920px] flex-col px-2 sm:px-3 pt-1.5 pb-1.5 gap-1.5">
      {/* Zweizeilige Werkzeugleiste: Hauptaktionen oben, Lese- & Markierwerkzeuge darunter */}
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 shrink-0 space-y-1.5">
        {/* Zeile 1: Navigation, Zoom, Themes & Dateiaktionen */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="font-display text-sm font-bold text-slate-900">PDF Notes</span>
            <button
              type="button"
              onClick={() => setUnderTheHoodToolId(tool.id)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-700"
              aria-label="Technik-Info zu PDF Notes"
              title="Wie PDF Notes lokal im Browser funktioniert"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>

            <span className="h-4 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setLeftOpen((o) => !o)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                leftOpen
                  ? 'border-blue-300 bg-blue-50 text-blue-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title="Linke Seitenleiste (Inhalt / Annotationen / Suche) ein- oder ausklappen"
            >
              <PanelLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Hub</span>
            </button>

            <button
              type="button"
              onClick={() => setRightOpen((o) => !o)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                rightOpen
                  ? 'border-blue-300 bg-blue-50 text-blue-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title="Notiz-Workspace ein- oder ausklappen"
            >
              <PanelRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Notizen</span>
            </button>

            <span className="hidden md:inline-block h-4 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

            <form onSubmit={handlePageInputSubmit} className="inline-flex items-center gap-1 text-xs">
              <button
                type="button"
                disabled={currentPageIndex <= 0}
                onClick={() => handleJumpToPage(currentPageIndex - 1)}
                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Vorherige Seite"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <input
                type="text"
                inputMode="numeric"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                aria-label="Aktuelle Seitenzahl"
                className="w-11 rounded border border-slate-300 bg-white px-1 py-0.5 text-center font-mono text-xs tabular-nums text-slate-800 focus:border-blue-500 focus:outline-none"
              />
              <span className="font-mono text-xs text-slate-500">/ {pdfDoc.numPages}</span>
              <button
                type="button"
                disabled={currentPageIndex >= pdfDoc.numPages - 1}
                onClick={() => handleJumpToPage(currentPageIndex + 1)}
                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                title="Nächste Seite"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </form>

            <div className="hidden sm:inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-1 py-0.5">
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.55, Number((s - 0.15).toFixed(2))))}
                className="rounded p-1 text-slate-600 hover:bg-white hover:text-slate-900"
                title="Verkleinern"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-11 text-center font-mono text-[11px] tabular-nums text-slate-700">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2.6, Number((s + 0.15).toFixed(2))))}
                className="rounded p-1 text-slate-600 hover:bg-white hover:text-slate-900"
                title="Vergrößern"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              role="group"
              aria-label="Lesemodus"
            >
              {(
                [
                  { id: 'light', label: 'Hell', icon: Sun },
                  { id: 'sepia', label: 'Sepia', icon: FileText },
                  { id: 'dark', label: 'Dunkel', icon: Moon },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                const active = readerTheme === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setReaderTheme(mode.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                    title={`Lesemodus: ${mode.label}`}
                  >
                    <Icon className="h-3 w-3" />
                    <span className="hidden xl:inline">{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMetadataModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              title="Dokument-Metadaten (Titel, Autor, Jahr, DOI)"
            >
              <BookMarked className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Metadaten</span>
            </button>

            {projectControls}

            <button
              type="button"
              onClick={handleSaveIndexedDb}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              title="Arbeitsstand lokal im Browser sichern"
            >
              {saveFeedback ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span className="hidden xl:inline">{saveFeedback ? 'Gesichert' : 'Sichern'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportProjectJson}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              title="Projektdatei (.lokalpdf-notes.json) herunterladen"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Projekt (.json)</span>
            </button>

            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setExportMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800 transition-colors disabled:opacity-60"
              >
                {isExporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Export</span>
                <ChevronDown className="h-3 w-3" />
              </button>
              {exportMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 z-50 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl text-xs space-y-0.5">
                  <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-500 border-b border-slate-100">
                    Markdown-Export (Obsidian, Notion, Zotero)
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExportMarkdown(false)}
                    className="w-full rounded-lg px-2.5 py-2 text-left text-slate-800 hover:bg-blue-50 hover:text-blue-900 transition-colors"
                  >
                    <div className="font-semibold">Markdown (.md)</div>
                    <div className="text-[11px] text-slate-500">
                      YAML-Metadaten, Notizen, Zitate & Tags
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportMarkdown(true)}
                    className="w-full rounded-lg px-2.5 py-2 text-left text-slate-800 hover:bg-blue-50 hover:text-blue-900 transition-colors"
                  >
                    <div className="font-semibold">Markdown inkl. Snapshots (.md)</div>
                    <div className="text-[11px] text-slate-500">
                      Alle Bildausschnitte direkt eingebettet
                    </div>
                  </button>
                  <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold text-slate-500 border-t border-slate-100">
                    Standardkonformer PDF-Export
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExportAnnotatedPdf(false)}
                    className="w-full rounded-lg px-2.5 py-2 text-left text-slate-800 hover:bg-blue-50 hover:text-blue-900 transition-colors"
                  >
                    <div className="font-semibold">PDF mit Markierungen (.pdf)</div>
                    <div className="text-[11px] text-slate-500">
                      Echte PDF-Highlights & Kommentare
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportAnnotatedPdf(true)}
                    className="w-full rounded-lg px-2.5 py-2 text-left text-slate-800 hover:bg-blue-50 hover:text-blue-900 transition-colors"
                  >
                    <div className="font-semibold">PDF + Notiz-Anhang (.pdf)</div>
                    <div className="text-[11px] text-slate-500">
                      Highlights + Exzerpt, Zitate & Snapshots
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Zeile 2: Werkzeuge (Textauswahl, Snapshot, Split-Pin, aktive Markerfarbe) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setInteractionMode('select')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                  interactionMode === 'select'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Text im PDF markieren und als Zitat übernehmen"
              >
                <MousePointer2 className="h-3.5 w-3.5" />
                <span>Text markieren</span>
              </button>
              <button
                type="button"
                onClick={() => setInteractionMode('snapshot')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                  interactionMode === 'snapshot'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Rechteck aufziehen, um Grafik, Tabelle oder Formel als Bildausschnitt zu speichern"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Snapshot</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                setPinnedPageIndex((prev) => (prev === null ? currentPageIndex : null))
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                pinnedPageIndex !== null
                  ? 'border-blue-400 bg-blue-50 text-blue-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title="Aktuelle PDF-Seite anheften (positionierbar im Tab oder in neuem Tab öffenbar)"
            >
              <Pin className="h-3.5 w-3.5" />
              <span>
                {pinnedPageIndex !== null
                  ? `Angeheftet: ${formatPageRef(pinnedPageIndex, pageLabels)} (lösen)`
                  : 'Seite anheften'}
              </span>
            </button>

            {originalPdfBytes && (
              <button
                type="button"
                onClick={handleToggleSplitSpreads}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  spreadsSplit
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
                title={
                  spreadsSplit
                    ? 'Buch-Doppelseiten wurden automatisch geteilt. Klicken, um das Original anzuzeigen.'
                    : 'Erkannte Doppelseiten wieder in Einzelseiten teilen'
                }
              >
                <span>{spreadsSplit ? 'Einzelseiten aktiv (Original)' : 'Doppelseiten teilen'}</span>
              </button>
            )}
          </div>

          {/* Semantische Standard-Markerfarbe */}
          <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
            <span className="hidden sm:inline font-medium text-slate-500">Markerfarbe:</span>
            <div className="flex items-center gap-1">
              {SEMANTIC_COLOR_PRESETS.map((preset) => {
                const label = customColorLabels?.[preset.id] || preset.defaultLabel;
                const active = defaultColorId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDefaultColorId(preset.id)}
                    className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 transition-all ${
                      active
                        ? 'border-slate-900 bg-slate-100 font-semibold text-slate-900'
                        : 'border-transparent hover:bg-slate-100'
                    }`}
                    title={label}
                  >
                    <span
                      className="h-3 w-3 rounded-full shrink-0 border border-black/10"
                      style={{ backgroundColor: preset.swatchHex }}
                    />
                    <span className="hidden 2xl:inline">{label.split('/')[0].trim()}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 3-Spalten-Workspace */}
      <div
        ref={workspaceRef}
        className="relative flex flex-1 min-h-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs"
      >
        {/* 1. Linke Seitenleiste (Wissens-Hub) */}
        {leftOpen && (
          <>
            <div
              className="hidden lg:flex h-full min-h-0 shrink-0 flex-col"
              style={{ width: leftWidth }}
            >
              <NotesSidebarHub
                activeTab={sidebarTab}
                onTabChange={setSidebarTab}
                outline={outline}
                pageCount={pdfDoc.numPages}
                pageLabels={pageLabels}
                currentPageIndex={currentPageIndex}
                onJumpToPage={handleJumpToPage}
                onJumpToHighlight={handleJumpToHighlight}
                onQuoteHighlight={handleQuoteHighlight}
                onDeleteHighlight={handleDeleteHighlight}
                highlights={highlights}
                snapshots={snapshots}
                onDeleteSnapshot={handleDeleteSnapshot}
                selectedColorFilter={colorFilter}
                onColorFilterChange={setColorFilter}
                selectedTagFilter={tagFilter}
                onTagFilterChange={setTagFilter}
                searchQuery={searchQuery}
                onSearchQueryChange={setSearchQuery}
                searchSourceFilter={searchSourceFilter}
                onSearchSourceFilterChange={setSearchSourceFilter}
                searchResults={searchResults}
                isIndexingPdf={isIndexingPdf}
                indexProgress={indexProgress}
                pdfIndexed={pdfIndexed}
                onTriggerIndexPdf={triggerIndexPdf}
                onSelectSearchResult={handleSelectSearchResult}
                customColorLabels={customColorLabels}
                onUpdateColorLabel={handleUpdateColorLabel}
              />
            </div>

            {/* Mobile Overlay-Drawer */}
            <div className="lg:hidden absolute inset-y-0 left-0 z-30 w-[min(85vw,320px)] shadow-2xl">
              <NotesSidebarHub
                activeTab={sidebarTab}
                onTabChange={setSidebarTab}
                outline={outline}
                pageCount={pdfDoc.numPages}
                pageLabels={pageLabels}
                currentPageIndex={currentPageIndex}
                onJumpToPage={(idx) => {
                  handleJumpToPage(idx);
                  setLeftOpen(false);
                }}
                onJumpToHighlight={(hl) => {
                  handleJumpToHighlight(hl);
                  setLeftOpen(false);
                }}
                onQuoteHighlight={handleQuoteHighlight}
                onDeleteHighlight={handleDeleteHighlight}
                highlights={highlights}
                snapshots={snapshots}
                onDeleteSnapshot={handleDeleteSnapshot}
                selectedColorFilter={colorFilter}
                onColorFilterChange={setColorFilter}
                selectedTagFilter={tagFilter}
                onTagFilterChange={setTagFilter}
                searchQuery={searchQuery}
                onSearchQueryChange={setSearchQuery}
                searchSourceFilter={searchSourceFilter}
                onSearchSourceFilterChange={setSearchSourceFilter}
                searchResults={searchResults}
                isIndexingPdf={isIndexingPdf}
                indexProgress={indexProgress}
                pdfIndexed={pdfIndexed}
                onTriggerIndexPdf={triggerIndexPdf}
                onSelectSearchResult={(res) => {
                  handleSelectSearchResult(res);
                  setLeftOpen(false);
                }}
                customColorLabels={customColorLabels}
                onUpdateColorLabel={handleUpdateColorLabel}
                onClose={() => setLeftOpen(false)}
              />
            </div>

            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={(e) => startResize('left', e)}
              className="hidden lg:block w-1.5 shrink-0 cursor-col-resize bg-transparent hover:bg-blue-200/70 transition-colors"
              title="Breite der Seitenleiste anpassen"
            />
          </>
        )}

        {/* 2. Zentraler Bereich: Wissenschaftlicher PDF-Reader */}
        <div className="flex flex-1 min-w-0 min-h-0 flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3 py-1 text-[11px] text-slate-600 shrink-0">
            <span className="truncate font-medium" title={pdfFileName}>
              {metadata.title || pdfFileName}
            </span>
            <button
              type="button"
              onClick={() => setMetadataModalOpen(true)}
              className="font-mono text-[10px] text-slate-500 hover:text-blue-700 shrink-0 cursor-pointer"
              title="Buch-Seitenzahlen oder Metadaten anpassen"
            >
              {formatPageRef(currentPageIndex, pageLabels)}
              {formatPageLabel(currentPageIndex, pageLabels) !== String(currentPageIndex + 1)
                ? ` (PDF ${currentPageIndex + 1})`
                : ''}
              /{pdfDoc.numPages} · {highlights.length} Mark. · {snapshots.length} Snap.
            </button>
          </div>
          <NotesLazyPdfReader
            ref={readerRef}
            pdfDoc={pdfDoc}
            pdfBytes={pdfBytes}
            pageLabels={pageLabels}
            scale={scale}
            theme={readerTheme}
            interactionMode={interactionMode}
            defaultColorId={defaultColorId}
            customColorLabels={customColorLabels}
            highlights={highlights}
            snapshots={snapshots}
            currentPageIndex={currentPageIndex}
            onCurrentPageChange={setCurrentPageIndex}
            pinnedPageIndex={pinnedPageIndex}
            onPinnedPageChange={setPinnedPageIndex}
            onUnpinSplit={() => setPinnedPageIndex(null)}
            onCreateHighlight={handleCreateHighlight}
            onUpdateHighlight={handleUpdateHighlight}
            onDeleteHighlight={handleDeleteHighlight}
            onQuoteHighlight={handleQuoteHighlight}
            onCreateSnapshot={handleCreateSnapshot}
            linkedHighlightIds={linkedHighlightIds}
            onJumpToNoteForHighlight={handleJumpToNoteForHighlight}
            onScrollNotify={() => setArrowTick((t) => t + 1)}
            onNotify={showToast}
          />
        </div>

        {/* 3. Rechter Bereich: Notiz-Workspace */}
        {rightOpen && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={(e) => startResize('right', e)}
              className="hidden md:block w-1.5 shrink-0 cursor-col-resize bg-transparent hover:bg-blue-200/70 transition-colors"
              title="Breite des Notizbereichs anpassen"
            />

            <aside
              aria-label="Notiz-Workspace"
              className="absolute inset-y-0 right-0 z-30 w-[min(92vw,380px)] shadow-2xl md:static md:inset-auto md:z-auto md:shadow-none md:w-auto flex h-full min-h-0 shrink-0 flex-col border-l border-slate-200 bg-slate-50/95 md:bg-slate-50/50"
              style={
                typeof window !== 'undefined' && window.innerWidth >= 768
                  ? { width: rightWidth }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 shrink-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <NotebookPen className="h-3.5 w-3.5 text-blue-700" />
                  <span>Notizen</span>
                </div>

                <button
                  type="button"
                  onClick={() => setRightOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 md:hidden"
                  aria-label="Notizbereich schließen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <NotesRichEditorPane
                ref={editorRef}
                currentPageIndex={currentPageIndex}
                pageCount={pdfDoc.numPages}
                pageLabels={pageLabels}
                documentHtml={documentHtml}
                loadVersion={projectLoadVersion}
                availableTags={availableTags}
                arrowsEnabled={arrowsEnabled}
                onToggleArrows={() => setArrowsEnabled((v) => !v)}
                onDocumentHtmlChange={setDocumentHtml}
                onJumpToDeepLink={handleJumpToDeepLink}
                onStartArrowDrag={handleStartArrowDrag}
                onEditorScroll={() => setArrowTick((t) => t + 1)}
                onNotify={showToast}
              />
            </aside>
          </>
        )}

        {/* Optionale SVG-Verbindungspfeile */}
        {(arrowCoords.length > 0 || dragArrowPreview) && (
          <svg
            className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <marker
                id="notes-arrow-head"
                markerWidth="8"
                markerHeight="8"
                refX="7"
                refY="4"
                orient="auto"
              >
                <path d="M0,0 L8,4 L0,8 Z" fill="#2563eb" />
              </marker>
            </defs>
            {arrowCoords.map((c) => {
              const cx = (c.x1 + c.x2) / 2;
              const d = `M ${c.x1} ${c.y1} C ${cx} ${c.y1}, ${cx} ${c.y2}, ${c.x2} ${c.y2}`;
              return (
                <path
                  key={c.id}
                  d={d}
                  fill="none"
                  stroke={c.color}
                  strokeWidth={2}
                  strokeOpacity={0.85}
                  markerEnd="url(#notes-arrow-head)"
                  className="pointer-events-auto cursor-pointer hover:stroke-rose-600"
                  onClick={() => {
                    const target = arrows.find((a) => a.id === c.id);
                    if (target) editorRef.current?.removeAnchorMarkById(target.anchorId);
                    setArrows((prev) => prev.filter((a) => a.id !== c.id));
                    showToast('Verbindungspfeil entfernt');
                  }}
                >
                  <title>Klicken, um Verbindungspfeil zu entfernen</title>
                </path>
              );
            })}
            {dragArrowPreview && (
              <path
                d={`M ${dragArrowPreview.x1} ${dragArrowPreview.y1} C ${(dragArrowPreview.x1 + dragArrowPreview.x2) / 2} ${dragArrowPreview.y1}, ${(dragArrowPreview.x1 + dragArrowPreview.x2) / 2} ${dragArrowPreview.y2}, ${dragArrowPreview.x2} ${dragArrowPreview.y2}`}
                fill="none"
                stroke="#2563eb"
                strokeWidth={2}
                strokeDasharray="5 4"
                markerEnd="url(#notes-arrow-head)"
              />
            )}
          </svg>
        )}

        {/* Kurze Status-Meldung */}
        {toastMsg && (
          <div className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-xl">
            {toastMsg}
          </div>
        )}
      </div>

      <NotesMetadataModal
        open={metadataModalOpen}
        metadata={metadata}
        currentPageIndex={currentPageIndex}
        currentPageLabel={formatPageLabel(currentPageIndex, pageLabels)}
        pageLabelSource={pageLabelSource}
        onApplyBookPageOffset={handleApplyBookPageOffset}
        onResetPageLabels={handleResetPageLabels}
        onSave={setMetadata}
        onClose={() => setMetadataModalOpen(false)}
      />

      {projectsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={() => setProjectsModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Gespeicherte PDF-Notes-Projekte
              </h2>
              <button
                type="button"
                onClick={() => setProjectsModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {savedProjects.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Noch keine lokal gespeicherten PDF-Notes-Projekte vorhanden.
              </p>
            ) : (
              <ul className="space-y-2 max-h-80 overflow-y-auto">
                {savedProjects.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        await openPdfFromBytes(new Uint8Array(p.pdfBytes), p.pdfFileName, p);
                        setProjectsModalOpen(false);
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="truncate text-sm font-semibold text-slate-900">{p.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.pdfFileName} · {new Date(p.updatedAt).toLocaleString('de-DE')}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteNotesProjectFromIndexedDb(p.id);
                        setSavedProjects((prev) => prev.filter((item) => item.id !== p.id));
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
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
