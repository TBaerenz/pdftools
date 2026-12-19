export type ToolId =
  | 'split'
  | 'merge'
  | 'edit'
  | 'notes'
  | 'compress'
  | 'rotate'
  | 'crop'
  | 'page-numbers'
  | 'pdf-to-word'
  | 'word-to-pdf'
  | 'excel-to-pdf'
  | 'jpg-to-pdf'
  | 'pdf-to-jpg'
  | 'sign'
  | 'protect'
  | 'unlock';

export type ActiveViewId = 'home' | ToolId;

export type ToolCategory = 'pinned' | 'pages-size' | 'convert' | 'security';

export type EngineType =
  | 'pdf-lib'
  | 'pdfjs-dist'
  | 'qpdf-wasm'
  | 'ghostscript-wasm'
  | 'zetajs-wasm';

export interface ToolDefinition {
  id: ToolId;
  name: string;
  englishName: string;
  category: ToolCategory;
  pinned?: boolean;
  shortDesc: string;
  acceptedExtensions: string[];
  acceptedMimeTypes: string[];
  multipleFiles?: boolean;
  engine: EngineType;
  engineLabel: string;
  underTheHood: {
    summary: string;
    algorithmType: 'js-vector' | 'js-canvas' | 'wasm-desktop';
    howItWorks: string;
    honestNote?: string;
    glossaryTerms: string[];
  };
}

export interface PdfTextBoxAnnotation {
  id: string;
  pageIndex: number; // 0-basiert
  /** X-Position relativ zur Ursprungs-PDF-Seite in PDF-Punkten (kann negativ oder > pageWidth sein!) */
  xPt: number;
  /** Y-Position von oben relativ zur Ursprungs-PDF-Seite in PDF-Punkten (kann negativ oder > pageHeight sein!) */
  yPt: number;
  widthPt: number;
  text: string;
  fontSize: number;
  lineHeight?: number;
  color: string;
}

export type PdfShapeKind =
  | 'check'
  | 'cross'
  | 'question'
  | 'exclamation'
  | 'star'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'highlight';

export type PdfEditorToolMode = 'text' | PdfShapeKind;

export interface PdfShapeAnnotation {
  id: string;
  pageIndex: number;
  kind: PdfShapeKind;
  /** Koordinaten in PDF-Punkten (Top-Left relativ zur Ursprungsseite) */
  x1Pt: number;
  y1Pt: number;
  x2Pt: number;
  y2Pt: number;
  color: string;
  strokeWidth?: number;
  filled?: boolean;
}

export interface PdfArrowTarget {
  pageIndex: number;
  /** Prozentual innerhalb der erweiterten oder ursprünglichen Seitenbox (0..1) */
  xPercent: number;
  yPercent: number;
}

export interface CompanionArrowLink {
  id: string;
  anchorId: string;
  anchorText: string;
  target: PdfArrowTarget;
  color: string;
}

export interface CompanionInlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  highlightColor?: string;
  anchorId?: string;
}

export interface CompanionBlock {
  type: 'h1' | 'h2' | 'p' | 'ul-li' | 'ol-li';
  indexInList?: number;
  indentLevel?: number;
  runs: CompanionInlineRun[];
}

export interface EditorProjectData {
  version: 1;
  id: string;
  name: string;
  updatedAt: number;
  pdfFileName: string;
  pdfBytes: ArrayBuffer;
  annotations: PdfTextBoxAnnotation[];
  shapes?: PdfShapeAnnotation[];
  companionHtml: string;
  companionPagesHtml?: string[];
  companionLineHeight?: number;
  companionWidthPt?: number;
  arrows: CompanionArrowLink[];
}

/* ============================================================================
 * PDF Notes – Eigenständige Typen für wissenschaftliches Lesen & Exzerpieren
 * (vollständig getrennt & abwärtskompatibel zu EditorProjectData)
 * ==========================================================================*/

export type PdfNotesSemanticColorId = 'yellow' | 'blue' | 'green' | 'red' | 'purple';

export type PdfNotesMode = 'document' | 'page-sync';

export type PdfNotesReaderTheme = 'light' | 'sepia' | 'dark';

export type PdfNotesSidebarTab = 'outline' | 'annotations' | 'search';

export interface PdfNotesRect {
  /** Normierte Seitenkoordinaten (0..1) relativ zur unskalierten PDF-Seite */
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent: number;
}

export interface PdfNotesHighlight {
  id: string;
  pageIndex: number; // 0-basiert
  rects: PdfNotesRect[];
  text: string;
  colorId: PdfNotesSemanticColorId;
  comment?: string;
  tags: string[];
  linkedNoteIds: string[];
  createdAt: number;
}

export interface PdfNotesSnapshot {
  id: string;
  pageIndex: number; // 0-basiert
  rect: PdfNotesRect;
  imageDataUrl: string;
  caption?: string;
  tags: string[];
  createdAt: number;
}

export interface PdfNotesOutlineItem {
  id: string;
  title: string;
  pageIndex: number; // 0-basiert, -1 falls nicht auflösbar
  level: number;
  children: PdfNotesOutlineItem[];
}

export interface PdfNotesMetadata {
  title: string;
  authors: string;
  year: string;
  doiOrSource: string;
  publisherOrJournal?: string;
}

export interface PdfNotesProjectData {
  version: 1;
  projectKind: 'pdf-notes';
  id: string;
  name: string;
  updatedAt: number;
  pdfFileName: string;
  pdfBytes: ArrayBuffer;
  metadata: PdfNotesMetadata;
  notesMode: PdfNotesMode;
  readerTheme: PdfNotesReaderTheme;
  documentHtml: string;
  pageNotesHtml: string[];
  highlights: PdfNotesHighlight[];
  snapshots: PdfNotesSnapshot[];
  arrows: CompanionArrowLink[];
  customColorLabels?: Partial<Record<PdfNotesSemanticColorId, string>>;
  lastPageIndex?: number;
  pageLabels?: string[];
  pageNumberOffset?: number;
  spreadsSplit?: boolean;
}

