import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Copy, GripVertical, Minus, MoveVertical, PaintBucket, Plus, Trash2 } from 'lucide-react';
import type {
  PdfEditorToolMode,
  PdfShapeAnnotation,
  PdfShapeKind,
  PdfTextBoxAnnotation,
} from '../../types/tools';
import {
  cancelCanvasRender,
  isRenderingCancelledError,
  loadPdfDocument,
  renderPageToCanvas,
} from '../../utils/pdfJsHelper';

interface PdfEditPageCanvasProps {
  pdfDoc: Awaited<ReturnType<typeof loadPdfDocument>>;
  pageIndex: number;
  zoom: number;
  activeToolMode: PdfEditorToolMode;
  toolColor: string;
  toolStrokeWidth: number;
  toolFilled?: boolean;
  annotations: PdfTextBoxAnnotation[];
  activeAnnotId: string | null;
  onSelectAnnot: (id: string | null) => void;
  onAddAnnotAt: (pageIndex: number, xPt: number, yPt: number) => void;
  onUpdateAnnot: (id: string, patch: Partial<PdfTextBoxAnnotation>) => void;
  onDeleteAnnot: (id: string) => void;
  shapes: PdfShapeAnnotation[];
  activeShapeId: string | null;
  onSelectShape: (id: string | null) => void;
  onAddShape: (shape: PdfShapeAnnotation) => void;
  onUpdateShape: (id: string, patch: Partial<PdfShapeAnnotation>) => void;
  onDeleteShape: (id: string) => void;
  onDuplicateShape?: (shape: PdfShapeAnnotation) => void;
  pageContainerRef?: (el: HTMLDivElement | null) => void;
  onPageRendered?: () => void;
}

const QUICK_COLORS = ['#0f172a', '#1d4ed8', '#dc2626', '#047857', '#7c3aed', '#eab308'];

interface AutoHeightTextareaProps {
  annot: PdfTextBoxAnnotation;
  zoom: number;
  isActive: boolean;
  onFocus: () => void;
  onChange: (value: string) => void;
  onBlur: () => void;
  onEscape: () => void;
}

const AutoHeightTextarea: React.FC<AutoHeightTextareaProps> = ({
  annot,
  zoom,
  isActive,
  onFocus,
  onChange,
  onBlur,
  onEscape,
}) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const lineHeightFactor = annot.lineHeight ?? 1.3;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [annot.text, annot.fontSize, lineHeightFactor, annot.widthPt, zoom]);

  return (
    <textarea
      ref={ref}
      autoFocus={isActive}
      value={annot.text}
      placeholder="Tippen..."
      rows={1}
      onFocus={onFocus}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onEscape();
        }
      }}
      style={{
        fontSize: `${annot.fontSize * zoom}px`,
        lineHeight: lineHeightFactor,
        color: annot.color,
      }}
      className="w-full resize-none overflow-hidden bg-transparent px-1 py-0.5 font-sans outline-none"
    />
  );
};

const FILLABLE_KINDS: ReadonlySet<PdfShapeKind> = new Set([
  'rect',
  'circle',
  'triangle',
  'diamond',
  'star',
]);

function buildStarPoints(minX: number, minY: number, w: number, h: number): string {
  const cx = minX + w / 2;
  const cy = minY + h / 2;
  const outerR = Math.min(w, h) * 0.48;
  const innerR = outerR * 0.42;
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

function renderShapeSvgContent(
  shape: {
    id: string;
    kind: PdfShapeKind;
    x1Pt: number;
    y1Pt: number;
    x2Pt: number;
    y2Pt: number;
    color: string;
    strokeWidth?: number;
    filled?: boolean;
  },
  extraLeftPt: number,
  extraTopPt: number,
  zoom: number,
  isDraft = false
) {
  const x1 = (extraLeftPt + shape.x1Pt) * zoom;
  const y1 = (extraTopPt + shape.y1Pt) * zoom;
  const x2 = (extraLeftPt + shape.x2Pt) * zoom;
  const y2 = (extraTopPt + shape.y2Pt) * zoom;

  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const w = Math.max(4 * zoom, maxX - minX);
  const h = Math.max(4 * zoom, maxY - minY);
  const sw = Math.max(1, (shape.strokeWidth ?? 2) * zoom);
  const opacity = isDraft ? 0.72 : 1;
  const fillColor = shape.filled ? shape.color : 'transparent';
  const fillOpacity = shape.filled ? 0.2 : 1;

  switch (shape.kind) {
    case 'rect':
      return (
        <rect
          x={minX}
          y={minY}
          width={w}
          height={h}
          fill={fillColor}
          fillOpacity={fillOpacity}
          stroke={shape.color}
          strokeWidth={sw}
          opacity={opacity}
        />
      );
    case 'highlight':
      return (
        <rect
          x={minX}
          y={minY}
          width={w}
          height={h}
          fill={shape.color}
          fillOpacity={isDraft ? 0.25 : 0.34}
          stroke={isDraft ? shape.color : 'none'}
          strokeWidth={isDraft ? 1 : 0}
        />
      );
    case 'circle':
      return (
        <ellipse
          cx={(minX + maxX) / 2}
          cy={(minY + maxY) / 2}
          rx={w / 2}
          ry={h / 2}
          fill={fillColor}
          fillOpacity={fillOpacity}
          stroke={shape.color}
          strokeWidth={sw}
          opacity={opacity}
        />
      );
    case 'triangle':
      return (
        <polygon
          points={`${minX + w / 2},${minY} ${maxX},${maxY} ${minX},${maxY}`}
          fill={fillColor}
          fillOpacity={fillOpacity}
          stroke={shape.color}
          strokeWidth={sw}
          strokeLinejoin="round"
          opacity={opacity}
        />
      );
    case 'diamond':
      return (
        <polygon
          points={`${minX + w / 2},${minY} ${maxX},${minY + h / 2} ${minX + w / 2},${maxY} ${minX},${minY + h / 2}`}
          fill={fillColor}
          fillOpacity={fillOpacity}
          stroke={shape.color}
          strokeWidth={sw}
          strokeLinejoin="round"
          opacity={opacity}
        />
      );
    case 'star':
      return (
        <g opacity={opacity}>
          <rect x={minX} y={minY} width={w} height={h} fill="transparent" />
          <polygon
            points={buildStarPoints(minX, minY, w, h)}
            fill={fillColor}
            fillOpacity={shape.filled ? 0.28 : 1}
            stroke={shape.color}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
        </g>
      );
    case 'check': {
      const p1x = minX + 0.16 * w;
      const p1y = minY + 0.54 * h;
      const p2x = minX + 0.42 * w;
      const p2y = minY + 0.82 * h;
      const p3x = minX + 0.86 * w;
      const p3y = minY + 0.18 * h;
      return (
        <g opacity={opacity}>
          <rect x={minX} y={minY} width={w} height={h} fill="transparent" />
          <polyline
            points={`${p1x},${p1y} ${p2x},${p2y} ${p3x},${p3y}`}
            fill="none"
            stroke={shape.color}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }
    case 'cross': {
      const padX = 0.15 * w;
      const padY = 0.15 * h;
      return (
        <g opacity={opacity}>
          <rect x={minX} y={minY} width={w} height={h} fill="transparent" />
          <line
            x1={minX + padX}
            y1={minY + padY}
            x2={maxX - padX}
            y2={maxY - padY}
            stroke={shape.color}
            strokeWidth={sw}
            strokeLinecap="round"
          />
          <line
            x1={minX + padX}
            y1={maxY - padY}
            x2={maxX - padX}
            y2={minY + padY}
            stroke={shape.color}
            strokeWidth={sw}
            strokeLinecap="round"
          />
        </g>
      );
    }
    case 'question': {
      const d = `M ${minX + 0.28 * w} ${minY + 0.3 * h} C ${minX + 0.28 * w} ${minY + 0.08 * h}, ${minX + 0.74 * w} ${minY + 0.08 * h}, ${minX + 0.74 * w} ${minY + 0.3 * h} C ${minX + 0.74 * w} ${minY + 0.48 * h}, ${minX + 0.5 * w} ${minY + 0.46 * h}, ${minX + 0.5 * w} ${minY + 0.64 * h}`;
      return (
        <g opacity={opacity}>
          <rect x={minX} y={minY} width={w} height={h} fill="transparent" />
          <path
            d={d}
            fill="none"
            stroke={shape.color}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx={minX + 0.5 * w}
            cy={minY + 0.84 * h}
            r={Math.max(1.2 * zoom, sw * 0.65)}
            fill={shape.color}
          />
        </g>
      );
    }
    case 'exclamation':
      return (
        <g opacity={opacity}>
          <rect x={minX} y={minY} width={w} height={h} fill="transparent" />
          <line
            x1={minX + 0.5 * w}
            y1={minY + 0.14 * h}
            x2={minX + 0.5 * w}
            y2={minY + 0.64 * h}
            stroke={shape.color}
            strokeWidth={sw}
            strokeLinecap="round"
          />
          <circle
            cx={minX + 0.5 * w}
            cy={minY + 0.84 * h}
            r={Math.max(1.2 * zoom, sw * 0.65)}
            fill={shape.color}
          />
        </g>
      );
    case 'line':
      return (
        <g opacity={opacity}>
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="transparent"
            strokeWidth={Math.max(12, sw + 8)}
          />
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={shape.color}
            strokeWidth={sw}
            strokeLinecap="round"
          />
        </g>
      );
    case 'arrow': {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(7 * zoom, sw * 3.2);
      const ax1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
      const ay1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
      const ax2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
      const ay2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
      return (
        <g opacity={opacity}>
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="transparent"
            strokeWidth={Math.max(12, sw + 8)}
          />
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={shape.color}
            strokeWidth={sw}
            strokeLinecap="round"
          />
          <polyline
            points={`${ax1},${ay1} ${x2},${y2} ${ax2},${ay2}`}
            fill="none"
            stroke={shape.color}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }
  }
}

export const PdfEditPageCanvas: React.FC<PdfEditPageCanvasProps> = ({
  pdfDoc,
  pageIndex,
  zoom,
  activeToolMode,
  toolColor,
  toolStrokeWidth,
  toolFilled = false,
  annotations,
  activeAnnotId,
  onSelectAnnot,
  onAddAnnotAt,
  onUpdateAnnot,
  onDeleteAnnot,
  shapes,
  activeShapeId,
  onSelectShape,
  onAddShape,
  onUpdateShape,
  onDeleteShape,
  onDuplicateShape,
  pageContainerRef,
  onPageRendered,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [pageSizePt, setPageSizePt] = useState({ widthPt: 595.28, heightPt: 841.89 });
  const [draftShape, setDraftShape] = useState<{
    kind: PdfShapeKind;
    x1Pt: number;
    y1Pt: number;
    x2Pt: number;
    y2Pt: number;
    color: string;
    strokeWidth: number;
    filled?: boolean;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    (async () => {
      try {
        const info = await renderPageToCanvas(pdfDoc, pageIndex + 1, canvas, zoom, () => cancelled);
        if (!cancelled) {
          setPageSizePt(info);
          onPageRendered?.();
        }
      } catch (err) {
        if (cancelled || isRenderingCancelledError(err)) return;
        console.warn(`[PDF Editor] Seite ${pageIndex + 1} konnte nicht gerendert werden:`, err);
      }
    })();
    return () => {
      cancelled = true;
      cancelCanvasRender(canvas);
    };
  }, [pdfDoc, pageIndex, zoom, onPageRendered]);

  const pageAnnots = annotations.filter((a) => a.pageIndex === pageIndex);
  const pageShapes = shapes.filter((s) => s.pageIndex === pageIndex);

  // Basis-Arbeitsfläche rund um die Ursprungsseite (in pt) + dynamisches Wachstum bei Randüberschreitung
  const BASE_MARGIN_PT = 110;
  let extraLeftPt = BASE_MARGIN_PT;
  let extraTopPt = 48;
  let extraRightPt = BASE_MARGIN_PT;
  let extraBottomPt = 48;

  for (const a of pageAnnots) {
    const lh = a.lineHeight ?? 1.3;
    const estLines = Math.max(1, a.text.split('\n').length);
    const estHeightPt = Math.max(40, estLines * a.fontSize * lh + 16);

    if (a.xPt < 0) {
      extraLeftPt = Math.max(extraLeftPt, Math.abs(a.xPt) + 32);
    }
    if (a.yPt < 0) {
      extraTopPt = Math.max(extraTopPt, Math.abs(a.yPt) + 32);
    }
    if (a.xPt + a.widthPt > pageSizePt.widthPt) {
      extraRightPt = Math.max(extraRightPt, a.xPt + a.widthPt - pageSizePt.widthPt + 32);
    }
    if (a.yPt + estHeightPt > pageSizePt.heightPt) {
      extraBottomPt = Math.max(extraBottomPt, a.yPt + estHeightPt + 8 - pageSizePt.heightPt);
    }
  }

  for (const s of pageShapes) {
    const sMinX = Math.min(s.x1Pt, s.x2Pt);
    const sMaxX = Math.max(s.x1Pt, s.x2Pt);
    const sMinY = Math.min(s.y1Pt, s.y2Pt);
    const sMaxY = Math.max(s.y1Pt, s.y2Pt);
    if (sMinX < 0) extraLeftPt = Math.max(extraLeftPt, Math.abs(sMinX) + 32);
    if (sMinY < 0) extraTopPt = Math.max(extraTopPt, Math.abs(sMinY) + 32);
    if (sMaxX > pageSizePt.widthPt) {
      extraRightPt = Math.max(extraRightPt, sMaxX - pageSizePt.widthPt + 32);
    }
    if (sMaxY > pageSizePt.heightPt) {
      extraBottomPt = Math.max(extraBottomPt, sMaxY - pageSizePt.heightPt + 32);
    }
  }

  // Dynamischer weißer Erweiterungshintergrund für Randnotizen & Formen
  let whiteLeftPt = 0;
  let whiteTopPt = 0;
  let whiteRightPt = pageSizePt.widthPt;
  let whiteBottomPt = pageSizePt.heightPt;

  for (const a of pageAnnots) {
    if (!a.text.trim() && a.id !== activeAnnotId) continue;
    const lh = a.lineHeight ?? 1.3;
    const estLines = Math.max(1, a.text.split('\n').length);
    const estHeightPt = Math.max(36, estLines * a.fontSize * lh + 12);

    whiteLeftPt = Math.min(whiteLeftPt, a.xPt - 16);
    whiteTopPt = Math.min(whiteTopPt, a.yPt - 16);
    whiteRightPt = Math.max(whiteRightPt, a.xPt + a.widthPt + 16);
    whiteBottomPt = Math.max(whiteBottomPt, a.yPt + estHeightPt);
  }

  for (const s of pageShapes) {
    whiteLeftPt = Math.min(whiteLeftPt, Math.min(s.x1Pt, s.x2Pt) - 16);
    whiteTopPt = Math.min(whiteTopPt, Math.min(s.y1Pt, s.y2Pt) - 16);
    whiteRightPt = Math.max(whiteRightPt, Math.max(s.x1Pt, s.x2Pt) + 16);
    whiteBottomPt = Math.max(whiteBottomPt, Math.max(s.y1Pt, s.y2Pt) + 16);
  }

  const totalWidthPx = (pageSizePt.widthPt + extraLeftPt + extraRightPt) * zoom;
  const totalHeightPx = (pageSizePt.heightPt + extraTopPt + extraBottomPt) * zoom;

  const originLeftPx = extraLeftPt * zoom;
  const originTopPx = extraTopPt * zoom;
  const originWidthPx = pageSizePt.widthPt * zoom;
  const originHeightPx = pageSizePt.heightPt * zoom;

  const clientToPt = (clientX: number, clientY: number) => {
    const rect = workspaceRef.current!.getBoundingClientRect();
    return {
      xPt: (clientX - rect.left) / zoom - extraLeftPt,
      yPt: (clientY - rect.top) / zoom - extraTopPt,
    };
  };

  const handleWorkspaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeToolMode !== 'text') return;
    if (
      (e.target as HTMLElement).closest('[data-pdf-annot-box]') ||
      (e.target as HTMLElement).closest('[data-pdf-shape-box]')
    ) {
      return;
    }
    const { xPt, yPt } = clientToPt(e.clientX, e.clientY);
    onSelectShape(null);
    onAddAnnotAt(pageIndex, xPt, yPt);
  };

  const handleWorkspacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeToolMode === 'text') return;
    if (
      (e.target as HTMLElement).closest('[data-pdf-annot-box]') ||
      (e.target as HTMLElement).closest('[data-pdf-shape-box]')
    ) {
      return;
    }
    e.preventDefault();
    onSelectAnnot(null);
    onSelectShape(null);

    const start = clientToPt(e.clientX, e.clientY);
    const kind = activeToolMode;
    const color = toolColor;
    const strokeWidth = toolStrokeWidth;
    const filled = FILLABLE_KINDS.has(kind) ? toolFilled : false;

    let currentX2 = start.xPt;
    let currentY2 = start.yPt;

    setDraftShape({
      kind,
      x1Pt: start.xPt,
      y1Pt: start.yPt,
      x2Pt: start.xPt,
      y2Pt: start.yPt,
      color,
      strokeWidth,
      filled,
    });

    const onMove = (ev: PointerEvent) => {
      if (!workspaceRef.current) return;
      const pt = clientToPt(ev.clientX, ev.clientY);
      currentX2 = pt.xPt;
      currentY2 = pt.yPt;
      setDraftShape({
        kind,
        x1Pt: start.xPt,
        y1Pt: start.yPt,
        x2Pt: currentX2,
        y2Pt: currentY2,
        color,
        strokeWidth,
        filled,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDraftShape(null);

      const dist = Math.hypot(currentX2 - start.xPt, currentY2 - start.yPt);
      let finalX1 = start.xPt;
      let finalY1 = start.yPt;
      let finalX2 = currentX2;
      let finalY2 = currentY2;

      if (dist < 5) {
        if (kind === 'check' || kind === 'cross' || kind === 'question' || kind === 'exclamation') {
          finalX1 = start.xPt - 11;
          finalY1 = start.yPt - 11;
          finalX2 = start.xPt + 11;
          finalY2 = start.yPt + 11;
        } else if (kind === 'star') {
          finalX1 = start.xPt - 13;
          finalY1 = start.yPt - 13;
          finalX2 = start.xPt + 13;
          finalY2 = start.yPt + 13;
        } else if (kind === 'rect' || kind === 'circle' || kind === 'triangle' || kind === 'diamond') {
          finalX1 = start.xPt - 18;
          finalY1 = start.yPt - 18;
          finalX2 = start.xPt + 18;
          finalY2 = start.yPt + 18;
        } else if (kind === 'highlight') {
          finalX1 = start.xPt - 40;
          finalY1 = start.yPt - 7;
          finalX2 = start.xPt + 40;
          finalY2 = start.yPt + 7;
        } else {
          finalX1 = start.xPt;
          finalY1 = start.yPt;
          finalX2 = start.xPt + 52;
          finalY2 = start.yPt;
        }
      }

      const id = crypto.randomUUID();
      onAddShape({
        id,
        pageIndex,
        kind,
        x1Pt: finalX1,
        y1Pt: finalY1,
        x2Pt: finalX2,
        y2Pt: finalY2,
        color,
        strokeWidth,
        ...(filled ? { filled: true } : {}),
      });
      onSelectShape(id);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag zum Verschieben eines Textfelds
  const startDragMove = (e: React.PointerEvent, annot: PdfTextBoxAnnotation) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origXPt = annot.xPt;
    const origYPt = annot.yPt;

    const onMove = (ev: PointerEvent) => {
      const dxPt = (ev.clientX - startX) / zoom;
      const dyPt = (ev.clientY - startY) / zoom;
      onUpdateAnnot(annot.id, { xPt: origXPt + dxPt, yPt: origYPt + dyPt });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Breitenanpassung per rechtem Handle
  const startResizeWidth = (e: React.PointerEvent, annot: PdfTextBoxAnnotation) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const origW = annot.widthPt;

    const onMove = (ev: PointerEvent) => {
      const dxPt = (ev.clientX - startX) / zoom;
      onUpdateAnnot(annot.id, { widthPt: Math.max(60, origW + dxPt) });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag zum Verschieben einer Form / Markierung
  const startShapeMove = (e: React.PointerEvent, shape: PdfShapeAnnotation) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectAnnot(null);
    onSelectShape(shape.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const { x1Pt, y1Pt, x2Pt, y2Pt } = shape;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / zoom;
      const dy = (ev.clientY - startY) / zoom;
      onUpdateShape(shape.id, {
        x1Pt: x1Pt + dx,
        y1Pt: y1Pt + dy,
        x2Pt: x2Pt + dx,
        y2Pt: y2Pt + dy,
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag zum Ändern eines Endpunkts oder einer Ecke einer Form
  const startShapeHandleDrag = (
    e: React.PointerEvent,
    shape: PdfShapeAnnotation,
    mode: 'p1' | 'p2' | 'br'
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { ...shape };

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / zoom;
      const dy = (ev.clientY - startY) / zoom;
      if (mode === 'p1') {
        onUpdateShape(shape.id, { x1Pt: orig.x1Pt + dx, y1Pt: orig.y1Pt + dy });
      } else if (mode === 'p2') {
        onUpdateShape(shape.id, { x2Pt: orig.x2Pt + dx, y2Pt: orig.y2Pt + dy });
      } else {
        // Untere rechte Ecke der Bounding-Box skalieren
        const maxIsX2 = orig.x2Pt >= orig.x1Pt;
        const maxIsY2 = orig.y2Pt >= orig.y1Pt;
        const patch: Partial<PdfShapeAnnotation> = {};
        if (maxIsX2) {
          patch.x2Pt = Math.max(orig.x1Pt + 8, orig.x2Pt + dx);
        } else {
          patch.x1Pt = Math.max(orig.x2Pt + 8, orig.x1Pt + dx);
        }
        if (maxIsY2) {
          patch.y2Pt = Math.max(orig.y1Pt + 8, orig.y2Pt + dy);
        } else {
          patch.y1Pt = Math.max(orig.y2Pt + 8, orig.y1Pt + dy);
        }
        onUpdateShape(shape.id, patch);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="flex flex-col items-center">
      <div className="mb-1.5 text-[11px] font-mono text-slate-500">
        Seite {pageIndex + 1} ·{' '}
        {activeToolMode === 'text'
          ? 'Klicke überall (auch über den Rand hinaus), um direkt zu schreiben'
          : 'Klicken oder ziehen, um Markierung / Form zu zeichnen'}
      </div>

      <div
        ref={workspaceRef}
        onClick={handleWorkspaceClick}
        onPointerDown={handleWorkspacePointerDown}
        style={{ width: totalWidthPx, height: totalHeightPx }}
        className={`relative rounded-xl border border-slate-200 bg-slate-200/50 shadow-inner select-none ${
          activeToolMode === 'text' ? 'cursor-text' : 'cursor-crosshair'
        }`}
      >
        {/* Automatisch wachsender weißer Papierhintergrund */}
        <div
          style={{
            left: (extraLeftPt + whiteLeftPt) * zoom,
            top: (extraTopPt + whiteTopPt) * zoom,
            width: (whiteRightPt - whiteLeftPt) * zoom,
            height: (whiteBottomPt - whiteTopPt) * zoom,
          }}
          className="absolute bg-white shadow-md transition-all duration-150"
        />

        {/* Originalseite (data-pdf-origin-page dient als stabiler Bezugspunkt für Pfeil-Zielkoordinaten!) */}
        <div
          ref={pageContainerRef}
          data-pdf-origin-page={pageIndex}
          style={{
            left: originLeftPx,
            top: originTopPx,
            width: originWidthPx,
            height: originHeightPx,
          }}
          className="absolute outline-1 outline-dashed outline-slate-300"
        >
          <canvas ref={canvasRef} className="block pointer-events-none" />
        </div>

        {/* SVG-Ebene für Haken, Kreuze, Formen, Linien & Markierungen */}
        <svg
          width={totalWidthPx}
          height={totalHeightPx}
          className="pointer-events-none absolute inset-0 z-10"
        >
          {pageShapes.map((shape) => (
            <g
              key={shape.id}
              data-pdf-shape-box
              className="pointer-events-auto cursor-move"
              onPointerDown={(e) => startShapeMove(e, shape)}
            >
              {renderShapeSvgContent(shape, extraLeftPt, extraTopPt, zoom)}
            </g>
          ))}

          {draftShape &&
            renderShapeSvgContent(
              { id: 'draft', ...draftShape },
              extraLeftPt,
              extraTopPt,
              zoom,
              true
            )}
        </svg>

        {/* Auswahlrahmen & schwebende Toolbar für aktive Form / Markierung */}
        {pageShapes.map((shape) => {
          if (shape.id !== activeShapeId) return null;
          const minX = Math.min(shape.x1Pt, shape.x2Pt);
          const maxX = Math.max(shape.x1Pt, shape.x2Pt);
          const minY = Math.min(shape.y1Pt, shape.y2Pt);
          const maxY = Math.max(shape.y1Pt, shape.y2Pt);
          const leftPx = (extraLeftPt + minX) * zoom;
          const topPx = (extraTopPt + minY) * zoom;
          const widthPx = Math.max(8, (maxX - minX) * zoom);
          const heightPx = Math.max(8, (maxY - minY) * zoom);
          const isLineLike = shape.kind === 'line' || shape.kind === 'arrow';
          const sw = shape.strokeWidth ?? 2;

          return (
            <div
              key={`ctrl-${shape.id}`}
              data-pdf-shape-box
              style={{ left: leftPx, top: topPx, width: widthPx, height: heightPx }}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-none absolute z-25 ring-1 ring-dashed ring-blue-600 rounded-xs"
            >
              {/* Schwebende Form-Toolbar */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute bottom-full left-0 mb-2 flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-900 px-2 py-1 text-xs text-white shadow-lg whitespace-nowrap z-30"
              >
                <button
                  type="button"
                  onPointerDown={(e) => startShapeMove(e, shape)}
                  className="cursor-grab active:cursor-grabbing rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                  title="Markierung verschieben"
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </button>

                {shape.kind !== 'highlight' && (
                  <>
                    <span className="h-3.5 w-px bg-slate-700" />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(shape.id, {
                          strokeWidth: Math.max(1, Number((sw - 0.5).toFixed(1))),
                        })
                      }
                      className="rounded p-1 hover:bg-slate-800"
                      title="Linie dünner"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="font-mono tabular-nums text-[11px] px-0.5">{sw}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShape(shape.id, {
                          strokeWidth: Math.min(8, Number((sw + 0.5).toFixed(1))),
                        })
                      }
                      className="rounded p-1 hover:bg-slate-800"
                      title="Linie dicker"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </>
                )}

                {FILLABLE_KINDS.has(shape.kind) && (
                  <>
                    <span className="h-3.5 w-px bg-slate-700" />
                    <button
                      type="button"
                      onClick={() => onUpdateShape(shape.id, { filled: !shape.filled })}
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-medium transition-colors ${
                        shape.filled
                          ? 'bg-blue-600 text-white hover:bg-blue-500'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                      title={shape.filled ? 'Nur Umriss anzeigen' : 'Halbtransparent füllen'}
                    >
                      <PaintBucket className="h-3 w-3" />
                      <span>{shape.filled ? 'Gefüllt' : 'Umriss'}</span>
                    </button>
                  </>
                )}

                <span className="h-3.5 w-px bg-slate-700" />

                <div className="flex items-center gap-1 px-0.5">
                  {QUICK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onUpdateShape(shape.id, { color: c })}
                      className={`h-3.5 w-3.5 rounded-full border ${
                        shape.color === c ? 'border-white scale-110' : 'border-slate-500'
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Farbe ${c}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={shape.color}
                    onChange={(e) => onUpdateShape(shape.id, { color: e.target.value })}
                    className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                    title="Eigene Farbe wählen"
                  />
                </div>

                <span className="h-3.5 w-px bg-slate-700" />

                {onDuplicateShape && (
                  <button
                    type="button"
                    onClick={() => onDuplicateShape(shape)}
                    className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                    title="Form / Symbol duplizieren"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onDeleteShape(shape.id)}
                  className="rounded p-1 text-rose-300 hover:bg-rose-900/60 hover:text-rose-100"
                  title="Markierung löschen"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Resize-Anfasser */}
              {isLineLike ? (
                <>
                  <div
                    onPointerDown={(e) => startShapeHandleDrag(e, shape, 'p1')}
                    style={{
                      left: (shape.x1Pt - minX) * zoom - 5,
                      top: (shape.y1Pt - minY) * zoom - 5,
                    }}
                    className="pointer-events-auto absolute h-3 w-3 rounded-full border-2 border-white bg-blue-600 shadow-xs cursor-move"
                    title="Startpunkt ziehen"
                  />
                  <div
                    onPointerDown={(e) => startShapeHandleDrag(e, shape, 'p2')}
                    style={{
                      left: (shape.x2Pt - minX) * zoom - 5,
                      top: (shape.y2Pt - minY) * zoom - 5,
                    }}
                    className="pointer-events-auto absolute h-3 w-3 rounded-full border-2 border-white bg-blue-600 shadow-xs cursor-move"
                    title="Endpunkt ziehen"
                  />
                </>
              ) : (
                <div
                  onPointerDown={(e) => startShapeHandleDrag(e, shape, 'br')}
                  className="pointer-events-auto absolute -right-1.5 -bottom-1.5 h-3 w-3 rounded-xs border border-white bg-blue-600 shadow-xs cursor-nwse-resize"
                  title="Größe anpassen"
                />
              )}
            </div>
          );
        })}

        {/* Textfelder mit schwebender Toolbar */}
        {pageAnnots.map((annot) => {
          const isActive = annot.id === activeAnnotId;
          const leftPx = (extraLeftPt + annot.xPt) * zoom;
          const topPx = (extraTopPt + annot.yPt) * zoom;
          const widthPx = annot.widthPt * zoom;

          return (
            <div
              key={annot.id}
              data-pdf-annot-box
              style={{ left: leftPx, top: topPx, width: widthPx }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectShape(null);
                onSelectAnnot(annot.id);
              }}
              className={`absolute z-20 group ${
                isActive
                  ? 'ring-2 ring-blue-600 rounded bg-white/85'
                  : 'hover:ring-1 hover:ring-blue-400 rounded'
              }`}
            >
              {/* Schwebende Toolbar direkt über dem aktiven Textfeld */}
              {isActive && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-full left-0 mb-1.5 flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-900 px-2 py-1 text-xs text-white shadow-lg whitespace-nowrap z-30"
                >
                  <button
                    type="button"
                    onPointerDown={(e) => startDragMove(e, annot)}
                    className="cursor-grab active:cursor-grabbing rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                    title="Textfeld verschieben"
                  >
                    <GripVertical className="h-3.5 w-3.5" />
                  </button>

                  <span className="h-3.5 w-px bg-slate-700" />

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAnnot(annot.id, { fontSize: Math.max(8, annot.fontSize - 1) })
                    }
                    className="rounded p-1 hover:bg-slate-800"
                    title="Schrift kleiner"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="font-mono tabular-nums text-[11px] px-0.5">
                    {annot.fontSize}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAnnot(annot.id, { fontSize: Math.min(36, annot.fontSize + 1) })
                    }
                    className="rounded p-1 hover:bg-slate-800"
                    title="Schrift größer"
                  >
                    <Plus className="h-3 w-3" />
                  </button>

                  <span className="h-3.5 w-px bg-slate-700" />

                  <div
                    className="flex items-center gap-0.5"
                    title="Zeilenabstand anpassen (z. B. für Linien auf Arbeitsblättern)"
                  >
                    <MoveVertical className="h-3 w-3 text-slate-400 mr-0.5" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => {
                        const cur = annot.lineHeight ?? 1.3;
                        onUpdateAnnot(annot.id, {
                          lineHeight: Math.max(0.8, Number((cur - 0.1).toFixed(1))),
                        });
                      }}
                      className="rounded p-1 hover:bg-slate-800"
                      title="Zeilenabstand verringern"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="font-mono tabular-nums text-[11px] px-0.5">
                      {(annot.lineHeight ?? 1.3).toFixed(1)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const cur = annot.lineHeight ?? 1.3;
                        onUpdateAnnot(annot.id, {
                          lineHeight: Math.min(3.0, Number((cur + 0.1).toFixed(1))),
                        });
                      }}
                      className="rounded p-1 hover:bg-slate-800"
                      title="Zeilenabstand vergrößern"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>

                  <span className="h-3.5 w-px bg-slate-700" />

                  <div className="flex items-center gap-1 px-0.5">
                    {QUICK_COLORS.slice(0, 5).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateAnnot(annot.id, { color: c })}
                        className={`h-3.5 w-3.5 rounded-full border ${
                          annot.color === c ? 'border-white scale-110' : 'border-slate-500'
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`Farbe ${c}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={annot.color}
                      onChange={(e) => onUpdateAnnot(annot.id, { color: e.target.value })}
                      className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                      title="Eigene Farbe wählen"
                    />
                  </div>

                  <span className="h-3.5 w-px bg-slate-700" />

                  <button
                    type="button"
                    onClick={() => onDeleteAnnot(annot.id)}
                    className="rounded p-1 text-rose-300 hover:bg-rose-900/60 hover:text-rose-100"
                    title="Textfeld löschen"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <AutoHeightTextarea
                annot={annot}
                zoom={zoom}
                isActive={isActive}
                onFocus={() => {
                  onSelectShape(null);
                  onSelectAnnot(annot.id);
                }}
                onChange={(val) => onUpdateAnnot(annot.id, { text: val })}
                onBlur={() => {
                  if (!annot.text.trim()) {
                    onDeleteAnnot(annot.id);
                  }
                }}
                onEscape={() => {
                  if (!annot.text.trim()) {
                    onDeleteAnnot(annot.id);
                  } else {
                    onSelectAnnot(null);
                  }
                }}
              />

              {/* Rechter Handle zur Breitenanpassung */}
              {isActive && (
                <div
                  onPointerDown={(e) => startResizeWidth(e, annot)}
                  title="Breite anpassen"
                  className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-blue-500/30 rounded-r"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
