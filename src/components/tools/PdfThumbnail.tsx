import React, { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { loadPdfDocument } from '../../utils/pdfJsHelper';

interface PdfThumbnailProps {
  pdfBytes: Uint8Array;
  altLabel?: string;
}

export const PdfThumbnail: React.FC<PdfThumbnailProps> = React.memo(({ pdfBytes, altLabel }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRendered(false);

    (async () => {
      try {
        const doc = await loadPdfDocument(pdfBytes);
        if (cancelled) return;
        const page = await doc.getPage(1);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const targetHeight = 64;
        const scale = targetHeight / baseViewport.height;
        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.max(1, Math.floor(viewport.width))}px`;
        canvas.style.height = `${Math.max(1, Math.floor(viewport.height))}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        if (!cancelled) setRendered(true);
      } catch {
        if (!cancelled) setRendered(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  return (
    <div
      className="relative flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white shadow-2xs"
      title={altLabel ? `Vorschau Seite 1: ${altLabel}` : 'Vorschau Seite 1'}
    >
      <canvas
        ref={canvasRef}
        className={`block max-h-full max-w-full transition-opacity ${
          rendered ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {!rendered && (
        <FileText className="absolute h-5 w-5 text-blue-600/70" aria-hidden="true" />
      )}
    </div>
  );
});

PdfThumbnail.displayName = 'PdfThumbnail';
