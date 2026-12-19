import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';

// Vite-kompatibler lokaler PDF.js Worker (funktioniert 100 % offline & mit COEP)
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export interface RenderedPageInfo {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
}

const MAX_CANVAS_PIXELS = 16_777_216; // 16 MP Sicherheitslimit (verhindert stille leere Canvas)
const MAX_CANVAS_SIDE = 8192;

const activeRenderTasks = new WeakMap<HTMLCanvasElement, pdfjsLib.RenderTask>();
const textLayerGenerations = new WeakMap<HTMLDivElement, number>();

function getPdfJsAssetBaseUrl(): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/';
  if (typeof window !== 'undefined' && window.location?.href) {
    return new URL('pdfjs/', new URL(base, window.location.href)).toString();
  }
  return base.endsWith('/') ? `${base}pdfjs/` : `${base}/pdfjs/`;
}

export function isRenderingCancelledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name;
  const message = String((err as { message?: string }).message || '');
  return (
    name === 'RenderingCancelledException' ||
    name === 'AbortException' ||
    message.includes('Rendering cancelled') ||
    message.includes('TextLayer task cancelled')
  );
}

export function cancelCanvasRender(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const prev = activeRenderTasks.get(canvas);
  if (prev) {
    activeRenderTasks.delete(canvas);
    try {
      prev.cancel();
    } catch {
      // Bereits abgeschlossen
    }
  }
}

export async function loadPdfDocument(pdfBytes: Uint8Array) {
  const assetBase = getPdfJsAssetBaseUrl();
  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes.slice(),
    cMapUrl: `${assetBase}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assetBase}standard_fonts/`,
    iccUrl: `${assetBase}iccs/`,
    wasmUrl: `${assetBase}wasm/`,
    useSystemFonts: true,
  });
  return await loadingTask.promise;
}

export async function renderPageToCanvas(
  pdfDoc: Awaited<ReturnType<typeof loadPdfDocument>>,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale = 1.5,
  isCancelled?: () => boolean
): Promise<{ widthPt: number; heightPt: number }> {
  // Laufenden Render-Task auf demselben Canvas sauber abbrechen,
  // damit React StrictMode / schnelles Zoomen niemals weiße Fehler-Canvas erzeugt.
  const previousTask = activeRenderTasks.get(canvas);
  if (previousTask) {
    activeRenderTasks.delete(canvas);
    try {
      previousTask.cancel();
      await previousTask.promise;
    } catch {
      // Erwarteter Abbruch
    }
  }

  if (isCancelled?.()) {
    throw new pdfjsLib.RenderingCancelledException('Render cancelled before start.');
  }

  const page = await pdfDoc.getPage(pageNumber);
  if (isCancelled?.()) {
    throw new pdfjsLib.RenderingCancelledException('Render cancelled after getPage.');
  }

  const baseViewport = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale });

  // DPR so begrenzen, dass Browser-Canvas-Limits niemals überschritten werden
  let dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const maxSide = Math.max(viewport.width * dpr, viewport.height * dpr);
  if (maxSide > MAX_CANVAS_SIDE) {
    dpr *= MAX_CANVAS_SIDE / maxSide;
  }
  const totalPixels = viewport.width * dpr * (viewport.height * dpr);
  if (totalPixels > MAX_CANVAS_PIXELS) {
    dpr *= Math.sqrt(MAX_CANVAS_PIXELS / totalPixels);
  }
  dpr = Math.max(0.25, dpr);

  const displayWidth = Math.max(1, Math.floor(viewport.width));
  const displayHeight = Math.max(1, Math.floor(viewport.height));
  canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
  canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
  canvas.style.width = `${displayWidth}px`;
  canvas.style.height = `${displayHeight}px`;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('2D-Canvas-Kontext nicht verfügbar.');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, displayWidth, displayHeight);

  const renderTask = page.render({
    canvasContext: ctx,
    viewport,
    canvas: null,
    background: 'rgb(255,255,255)',
  });
  activeRenderTasks.set(canvas, renderTask);

  try {
    await renderTask.promise;
  } finally {
    if (activeRenderTasks.get(canvas) === renderTask) {
      activeRenderTasks.delete(canvas);
    }
  }

  return {
    widthPt: baseViewport.width,
    heightPt: baseViewport.height,
  };
}

export async function renderTextLayerToContainer(
  pdfDoc: Awaited<ReturnType<typeof loadPdfDocument>>,
  pageNumber: number,
  container: HTMLDivElement,
  scale: number,
  isCancelled?: () => boolean
): Promise<pdfjsLib.TextLayer | null> {
  const generation = (textLayerGenerations.get(container) ?? 0) + 1;
  textLayerGenerations.set(container, generation);
  const isStale = () => isCancelled?.() || textLayerGenerations.get(container) !== generation;

  const page = await pdfDoc.getPage(pageNumber);
  if (isStale()) return null;

  const viewport = page.getViewport({ scale });
  const textContent = await page.getTextContent();
  if (isStale()) return null;

  container.innerHTML = '';
  container.style.setProperty('--total-scale-factor', String(viewport.scale));
  container.style.setProperty('--scale-round-x', '1px');
  container.style.setProperty('--scale-round-y', '1px');

  const textLayer = new pdfjsLib.TextLayer({
    textContentSource: textContent,
    container,
    viewport,
  });
  await textLayer.render();

  if (isStale()) {
    textLayer.cancel();
    return null;
  }
  return textLayer;
}

export async function pdfToJpgZipBytes(
  pdfBytes: Uint8Array,
  dpi: 72 | 150 | 300,
  quality = 0.9,
  onProgress?: (current: number, total: number) => void
): Promise<{ zipBytes: Uint8Array; singleImageBytes?: Uint8Array; pageCount: number }> {
  const doc = await loadPdfDocument(pdfBytes);
  const total = doc.numPages;
  const scale = dpi / 72;
  const zip = new JSZip();
  let firstImageBytes: Uint8Array | undefined;

  for (let i = 1; i <= total; i++) {
    onProgress?.(i, total);
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas-Rendering fehlgeschlagen.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('JPG-Konvertierung fehlgeschlagen'))),
        'image/jpeg',
        quality
      );
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (i === 1) firstImageBytes = bytes;
    const padded = String(i).padStart(3, '0');
    zip.file(`Seite_${padded}.jpg`, bytes);
  }

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return {
    zipBytes,
    singleImageBytes: total === 1 ? firstImageBytes : undefined,
    pageCount: total,
  };
}

export async function pdfToDocxBytes(
  pdfBytes: Uint8Array,
  onProgress?: (current: number, total: number) => void
): Promise<Uint8Array> {
  const pdfDoc = await loadPdfDocument(pdfBytes);
  const total = pdfDoc.numPages;
  const paragraphs: Paragraph[] = [];

  for (let p = 1; p <= total; p++) {
    onProgress?.(p, total);
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();

    interface TextLineItem {
      str: string;
      x: number;
      y: number;
      height: number;
    }

    const items: TextLineItem[] = [];
    for (const raw of content.items) {
      if ('str' in raw && raw.str.trim()) {
        const tx = raw.transform;
        items.push({
          str: raw.str,
          x: tx[4],
          y: tx[5],
          height: Math.hypot(tx[2], tx[3]) || Math.abs(tx[0]) || 11,
        });
      }
    }

    // Nach Y absteigend (oben -> unten), dann X aufsteigend sortieren
    items.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 4) return b.y - a.y;
      return a.x - b.x;
    });

    // Zeilen gruppieren
    const lines: { y: number; text: string; maxFont: number }[] = [];
    for (const item of items) {
      const existing = lines.find((l) => Math.abs(l.y - item.y) <= 4.5);
      if (existing) {
        existing.text += (existing.text.endsWith('-') ? '' : ' ') + item.str;
        existing.maxFont = Math.max(existing.maxFont, item.height);
      } else {
        lines.push({ y: item.y, text: item.str, maxFont: item.height });
      }
    }

    if (p > 1) {
      paragraphs.push(new Paragraph({ pageBreakBefore: true, children: [] }));
    }

    for (const line of lines) {
      const clean = line.text.replace(/\s+/g, ' ').trim();
      if (!clean) continue;

      if (line.maxFont >= 16) {
        paragraphs.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [new TextRun({ text: clean })],
          })
        );
      } else if (line.maxFont >= 13.5) {
        paragraphs.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: clean })],
          })
        );
      } else {
        paragraphs.push(
          new Paragraph({
            children: [new TextRun({ text: clean })],
          })
        );
      }
    }
  }

  if (paragraphs.length === 0) {
    paragraphs.push(
      new Paragraph({
        children: [
          new TextRun({
            text: 'Hinweis: Dieses PDF enthält keinen auslesbaren Text (z. B. reiner Bild-Scan).',
          }),
        ],
      })
    );
  }

  const docx = new Document({
    sections: [{ properties: {}, children: paragraphs }],
  });
  const blob = await Packer.toBlob(docx);
  return new Uint8Array(await blob.arrayBuffer());
}
