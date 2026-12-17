export type ToolId =
  | 'split'
  | 'merge'
  | 'edit'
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
  | 'rect'
  | 'circle'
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
