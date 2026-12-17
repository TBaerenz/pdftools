import React, { useEffect, useRef, useState } from 'react';
import { Loader2, RotateCcw, RotateCw } from 'lucide-react';
import { loadPdfDocument } from '../../utils/pdfJsHelper';

interface RotatePagesPanelProps {
  pdfBytes: Uint8Array;
  pageCount: number;
  addedDegrees: number[];
  onChangeDegrees: React.Dispatch<React.SetStateAction<number[]>>;
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export const RotatePagesPanel: React.FC<RotatePagesPanelProps> = ({
  pdfBytes,
  pageCount,
  addedDegrees,
  onChangeDegrees,
}) => {
  const canvasMapRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const [renderedPages, setRenderedPages] = useState<Set<number>>(() => new Set());
  const [isLoadingThumbs, setIsLoadingThumbs] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setRenderedPages(new Set());
    setIsLoadingThumbs(true);

    (async () => {
      try {
        const doc = await loadPdfDocument(pdfBytes);
        if (cancelled) return;
        const total = doc.numPages;

        for (let p = 1; p <= total; p++) {
          if (cancelled) return;
          const canvas = canvasMapRef.current.get(p);
          if (!canvas) continue;

          const page = await doc.getPage(p);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const maxDim = Math.max(baseViewport.width, baseViewport.height);
          const scale = 112 / Math.max(1, maxDim);
          const viewport = page.getViewport({ scale });
          const dpr = Math.min(window.devicePixelRatio || 1, 2);

          canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
          canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
          canvas.style.width = `${Math.max(1, Math.floor(viewport.width))}px`;
          canvas.style.height = `${Math.max(1, Math.floor(viewport.height))}px`;

          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, viewport.width, viewport.height);

          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          if (cancelled) return;

          setRenderedPages((prev) => {
            const next = new Set(prev);
            next.add(p);
            return next;
          });
        }
      } finally {
        if (!cancelled) {
          setIsLoadingThumbs(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfBytes, pageCount]);

  const rotateOne = (idx: number, delta: number) => {
    onChangeDegrees((prev) => {
      const next = Array.from({ length: pageCount }, (_, i) => prev[i] ?? 0);
      next[idx] = normalizeDeg(next[idx] + delta);
      return next;
    });
  };

  const rotateAll = (delta: number) => {
    onChangeDegrees((prev) =>
      Array.from({ length: pageCount }, (_, i) => normalizeDeg((prev[i] ?? 0) + delta))
    );
  };

  const resetAll = () => {
    onChangeDegrees(Array(pageCount).fill(0));
  };

  const changedCount = Array.from({ length: pageCount }, (_, i) =>
    normalizeDeg(addedDegrees[i] ?? 0)
  ).filter((d) => d !== 0).length;

  return (
    <div className="space-y-4">
      {/* Globale Schnellaktionen */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 mr-1">Alle Seiten:</span>
          <button
            type="button"
            onClick={() => rotateAll(270)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>90° links</span>
          </button>
          <button
            type="button"
            onClick={() => rotateAll(90)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>90° rechts</span>
          </button>
          <button
            type="button"
            onClick={() => rotateAll(180)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <span>180°</span>
          </button>
          {changedCount > 0 && (
            <button
              type="button"
              onClick={resetAll}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
            >
              Zurücksetzen
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-600">
          {isLoadingThumbs && <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />}
          <span className="font-mono tabular-nums">
            {changedCount} von {pageCount} Seiten gedreht
          </span>
        </div>
      </div>

      {/* Einzelne Seiten mit Live-Vorschau */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
        {Array.from({ length: pageCount }, (_, idx) => {
          const pageNumber = idx + 1;
          const deg = normalizeDeg(addedDegrees[idx] ?? 0);
          const isRendered = renderedPages.has(pageNumber);

          return (
            <div
              key={pageNumber}
              className={`flex flex-col rounded-xl border p-2.5 transition-colors ${
                deg !== 0
                  ? 'border-blue-400 bg-blue-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              {/* Quadratischer Vorschau-Rahmen, damit Hoch- und Querformat beim Drehen nie abschneiden */}
              <div className="relative flex h-40 w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100 border border-slate-200/70">
                <div
                  className="transition-transform duration-200 flex items-center justify-center"
                  style={{ transform: `rotate(${deg}deg)` }}
                >
                  <canvas
                    ref={(el) => {
                      if (el) canvasMapRef.current.set(pageNumber, el);
                      else canvasMapRef.current.delete(pageNumber);
                    }}
                    className={`block rounded-xs bg-white shadow-xs transition-opacity ${
                      isRendered ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </div>
                {!isRendered && (
                  <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                  </div>
                )}

                {deg !== 0 && (
                  <span className="absolute top-1.5 right-1.5 rounded-md bg-blue-700 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow-xs">
                    {deg === 270 ? '-90°' : `+${deg}°`}
                  </span>
                )}
              </div>

              {/* Fußzeile pro Seite mit Buttons */}
              <div className="mt-2 flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-slate-700">Seite {pageNumber}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => rotateOne(idx, 270)}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 hover:text-blue-700 transition-colors"
                    title={`Seite ${pageNumber} um 90° links drehen`}
                    aria-label={`Seite ${pageNumber} um 90° links drehen`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => rotateOne(idx, 90)}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 hover:text-blue-700 transition-colors"
                    title={`Seite ${pageNumber} um 90° rechts drehen`}
                    aria-label={`Seite ${pageNumber} um 90° rechts drehen`}
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
