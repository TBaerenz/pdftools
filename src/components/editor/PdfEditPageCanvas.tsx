import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GripVertical, Minus, MoveVertical, Plus, Trash2 } from 'lucide-react';
import type { PdfTextBoxAnnotation } from '../../types/tools';
import { loadPdfDocument, renderPageToCanvas } from '../../utils/pdfJsHelper';

interface PdfEditPageCanvasProps {
  pdfDoc: Awaited<ReturnType<typeof loadPdfDocument>>;
  pageIndex: number;
  zoom: number;
  annotations: PdfTextBoxAnnotation[];
  activeAnnotId: string | null;
  onSelectAnnot: (id: string | null) => void;
  onAddAnnotAt: (pageIndex: number, xPt: number, yPt: number) => void;
  onUpdateAnnot: (id: string, patch: Partial<PdfTextBoxAnnotation>) => void;
  onDeleteAnnot: (id: string) => void;
  pageContainerRef?: (el: HTMLDivElement | null) => void;
  onPageRendered?: () => void;
}

const QUICK_COLORS = ['#0f172a', '#1d4ed8', '#dc2626', '#047857', '#7c3aed'];

interface AutoHeightTextareaProps {
  annot: PdfTextBoxAnnotation;
  zoom: number;
  isActive: boolean;
  onFocus: () => void;
  onChange: (value: string) => void;
  onBlur: () => void;
}

const AutoHeightTextarea: React.FC<AutoHeightTextareaProps> = ({
  annot,
  zoom,
  isActive,
  onFocus,
  onChange,
  onBlur,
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
      style={{
        fontSize: `${annot.fontSize * zoom}px`,
        lineHeight: lineHeightFactor,
        color: annot.color,
      }}
      className="w-full resize-none overflow-hidden bg-transparent px-1 py-0.5 font-sans outline-none"
    />
  );
};

export const PdfEditPageCanvas: React.FC<PdfEditPageCanvasProps> = ({
  pdfDoc,
  pageIndex,
  zoom,
  annotations,
  activeAnnotId,
  onSelectAnnot,
  onAddAnnotAt,
  onUpdateAnnot,
  onDeleteAnnot,
  pageContainerRef,
  onPageRendered,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pageSizePt, setPageSizePt] = useState({ widthPt: 595.28, heightPt: 841.89 });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!canvasRef.current) return;
      const info = await renderPageToCanvas(pdfDoc, pageIndex + 1, canvasRef.current, zoom);
      if (!cancelled) {
        setPageSizePt(info);
        onPageRendered?.();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageIndex, zoom, onPageRendered]);

  const pageAnnots = annotations.filter((a) => a.pageIndex === pageIndex);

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

  // Dynamischer weißer Erweiterungshintergrund für Randnotizen (wächst exakt bei Überstand)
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

  const totalWidthPx = (pageSizePt.widthPt + extraLeftPt + extraRightPt) * zoom;
  const totalHeightPx = (pageSizePt.heightPt + extraTopPt + extraBottomPt) * zoom;

  const originLeftPx = extraLeftPt * zoom;
  const originTopPx = extraTopPt * zoom;
  const originWidthPx = pageSizePt.widthPt * zoom;
  const originHeightPx = pageSizePt.heightPt * zoom;

  const handleWorkspaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-pdf-annot-box]')) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const clickXPt = (e.clientX - rect.left) / zoom - extraLeftPt;
    const clickYPt = (e.clientY - rect.top) / zoom - extraTopPt;
    onAddAnnotAt(pageIndex, clickXPt, clickYPt);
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

  return (
    <div className="flex flex-col items-center">
      <div className="mb-1.5 text-[11px] font-mono text-slate-500">
        Seite {pageIndex + 1} · Klicke überall (auch über den Rand hinaus), um direkt zu schreiben
      </div>

      <div
        onClick={handleWorkspaceClick}
        style={{ width: totalWidthPx, height: totalHeightPx }}
        className="relative rounded-xl border border-slate-200 bg-slate-200/50 shadow-inner cursor-text select-none"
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
                onSelectAnnot(annot.id);
              }}
              className={`absolute z-20 group ${
                isActive ? 'ring-2 ring-blue-600 rounded bg-white/85' : 'hover:ring-1 hover:ring-blue-400 rounded'
              }`}
            >
              {/* Schwebende Toolbar direkt über dem aktiven Textfeld */}
              {isActive && (
                <div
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
                    {QUICK_COLORS.map((c) => (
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
                onFocus={() => onSelectAnnot(annot.id)}
                onChange={(val) => onUpdateAnnot(annot.id, { text: val })}
                onBlur={() => {
                  if (!annot.text.trim()) {
                    onDeleteAnnot(annot.id);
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
