import React, { useEffect, useRef, useState } from 'react';
import { loadPdfDocument, renderPageToCanvas } from '../../utils/pdfJsHelper';

export interface CropMarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface CropPreviewBoxProps {
  pdfBytes: Uint8Array;
  marginsMm: CropMarginsMm;
  onChangeMarginsMm: (next: CropMarginsMm) => void;
}

type DragHandle =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'move';

const MM_TO_PT = 2.83465;

export const CropPreviewBox: React.FC<CropPreviewBoxProps> = ({
  pdfBytes,
  marginsMm,
  onChangeMarginsMm,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameWrapperRef = useRef<HTMLDivElement | null>(null);
  const [pagePt, setPagePt] = useState({ widthPt: 595, heightPt: 842 });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!canvasRef.current) return;
      const doc = await loadPdfDocument(pdfBytes);
      if (cancelled) return;
      const size = await renderPageToCanvas(doc, 1, canvasRef.current, 0.85);
      if (!cancelled) setPagePt(size);
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  const pageWidthMm = pagePt.widthPt / MM_TO_PT;
  const pageHeightMm = pagePt.heightPt / MM_TO_PT;

  const rawLeftPct = Math.max(0, ((marginsMm.left * MM_TO_PT) / pagePt.widthPt) * 100);
  const rawRightPct = Math.max(0, ((marginsMm.right * MM_TO_PT) / pagePt.widthPt) * 100);
  const rawTopPct = Math.max(0, ((marginsMm.top * MM_TO_PT) / pagePt.heightPt) * 100);
  const rawBottomPct = Math.max(0, ((marginsMm.bottom * MM_TO_PT) / pagePt.heightPt) * 100);

  const leftPct = Math.min(92 - Math.min(92, rawRightPct), rawLeftPct);
  const rightPct = Math.min(92 - leftPct, rawRightPct);
  const topPct = Math.min(92 - Math.min(92, rawBottomPct), rawTopPct);
  const bottomPct = Math.min(92 - topPct, rawBottomPct);

  const startDrag = (handle: DragHandle, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const wrapper = frameWrapperRef.current;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const startMargins = { ...marginsMm };
    const minRemainMm = 14;

    const clampRound = (val: number, min: number, max: number) =>
      Math.max(min, Math.min(max, Math.round(val)));

    const onMove = (ev: PointerEvent) => {
      const dxMm = ((ev.clientX - startX) / rect.width) * pageWidthMm;
      const dyMm = ((ev.clientY - startY) / rect.height) * pageHeightMm;

      let nextTop = startMargins.top;
      let nextBottom = startMargins.bottom;
      let nextLeft = startMargins.left;
      let nextRight = startMargins.right;

      if (handle === 'move') {
        const availW = startMargins.left + startMargins.right;
        const availH = startMargins.top + startMargins.bottom;
        nextLeft = clampRound(startMargins.left + dxMm, 0, availW);
        nextRight = Math.max(0, Math.round(availW - nextLeft));
        nextTop = clampRound(startMargins.top + dyMm, 0, availH);
        nextBottom = Math.max(0, Math.round(availH - nextTop));
      } else {
        if (handle.includes('left')) {
          nextLeft = clampRound(
            startMargins.left + dxMm,
            0,
            Math.max(0, Math.floor(pageWidthMm - startMargins.right - minRemainMm))
          );
        }
        if (handle.includes('right')) {
          nextRight = clampRound(
            startMargins.right - dxMm,
            0,
            Math.max(0, Math.floor(pageWidthMm - startMargins.left - minRemainMm))
          );
        }
        if (handle.includes('top')) {
          nextTop = clampRound(
            startMargins.top + dyMm,
            0,
            Math.max(0, Math.floor(pageHeightMm - startMargins.bottom - minRemainMm))
          );
        }
        if (handle.includes('bottom')) {
          nextBottom = clampRound(
            startMargins.bottom - dyMm,
            0,
            Math.max(0, Math.floor(pageHeightMm - startMargins.top - minRemainMm))
          );
        }
      }

      onChangeMarginsMm({
        top: nextTop,
        right: nextRight,
        bottom: nextBottom,
        left: nextLeft,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-100 p-4 flex flex-col items-center">
      <span className="text-xs font-medium text-slate-600 mb-2 text-center">
        Vorschau Seite 1 – roten Rand direkt mit der Maus ziehen
      </span>
      <div
        ref={frameWrapperRef}
        className="relative inline-block overflow-hidden rounded shadow-sm select-none touch-none"
      >
        <canvas ref={canvasRef} className="block bg-white rounded" />

        {/* Interaktiver Zuschnitt-Rahmen (roter Rand + Ecken + Verschieben) */}
        <div
          onPointerDown={(e) => startDrag('move', e)}
          className="absolute border-2 border-rose-600 cursor-move"
          style={{
            top: `${topPct}%`,
            bottom: `${bottomPct}%`,
            left: `${leftPct}%`,
            right: `${rightPct}%`,
            boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.28)',
          }}
        >
          {/* Oben */}
          <div
            onPointerDown={(e) => startDrag('top', e)}
            className="absolute -top-2 inset-x-2 h-4 cursor-ns-resize flex items-center justify-center"
            title="Oberen Rand ziehen"
          >
            <span className="h-1 w-8 rounded-full bg-rose-600 shadow-xs" />
          </div>

          {/* Unten */}
          <div
            onPointerDown={(e) => startDrag('bottom', e)}
            className="absolute -bottom-2 inset-x-2 h-4 cursor-ns-resize flex items-center justify-center"
            title="Unteren Rand ziehen"
          >
            <span className="h-1 w-8 rounded-full bg-rose-600 shadow-xs" />
          </div>

          {/* Links */}
          <div
            onPointerDown={(e) => startDrag('left', e)}
            className="absolute -left-2 inset-y-2 w-4 cursor-ew-resize flex items-center justify-center"
            title="Linken Rand ziehen"
          >
            <span className="w-1 h-8 rounded-full bg-rose-600 shadow-xs" />
          </div>

          {/* Rechts */}
          <div
            onPointerDown={(e) => startDrag('right', e)}
            className="absolute -right-2 inset-y-2 w-4 cursor-ew-resize flex items-center justify-center"
            title="Rechten Rand ziehen"
          >
            <span className="w-1 h-8 rounded-full bg-rose-600 shadow-xs" />
          </div>

          {/* 4 Ecken */}
          <div
            onPointerDown={(e) => startDrag('top-left', e)}
            className="absolute -top-1.5 -left-1.5 h-3.5 w-3.5 rounded-xs border border-white bg-rose-600 cursor-nwse-resize shadow-xs"
            title="Ecke oben links ziehen"
          />
          <div
            onPointerDown={(e) => startDrag('top-right', e)}
            className="absolute -top-1.5 -right-1.5 h-3.5 w-3.5 rounded-xs border border-white bg-rose-600 cursor-nesw-resize shadow-xs"
            title="Ecke oben rechts ziehen"
          />
          <div
            onPointerDown={(e) => startDrag('bottom-left', e)}
            className="absolute -bottom-1.5 -left-1.5 h-3.5 w-3.5 rounded-xs border border-white bg-rose-600 cursor-nesw-resize shadow-xs"
            title="Ecke unten links ziehen"
          />
          <div
            onPointerDown={(e) => startDrag('bottom-right', e)}
            className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 rounded-xs border border-white bg-rose-600 cursor-nwse-resize shadow-xs"
            title="Ecke unten rechts ziehen"
          />
        </div>
      </div>
    </div>
  );
};
