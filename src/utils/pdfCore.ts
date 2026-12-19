import { LineCapStyle, PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import type {
  CompanionArrowLink,
  CompanionBlock,
  PdfShapeAnnotation,
  PdfTextBoxAnnotation,
} from '../types/tools';

/**
 * Ersetzt Zeichen außerhalb von WinAnsi (StandardFonts.Helvetica) sicher,
 * damit pdf-lib bei Sonderzeichen oder Emojis niemals abstürzt.
 * Deutsche Umlaute (ä, ö, ü, ß, Ä, Ö, Ü) sowie € sind vollständig in WinAnsi enthalten.
 */
export function sanitizeWinAnsiText(input: string): string {
  return input
    .replace(/\u2022/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF\u20AC\n]/g, '?');
}

export function hexToRgbColor(hex: string) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return rgb(0.06, 0.09, 0.16);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0
  );
}

/**
 * Parst Seitenbereiche wie "1-3, 5, 7-8" in 0-basierte Seitenindizes.
 */
export function parsePageRanges(input: string, maxPages: number): number[] {
  const trimmed = input.trim();
  if (!trimmed) {
    return Array.from({ length: maxPages }, (_, i) => i);
  }
  const indices = new Set<number>();
  const rawParts = trimmed.split(',');
  const parts = rawParts.map((s) => s.trim());

  if (parts.some((p) => p.length === 0)) {
    throw new Error('Ungültige Eingabe – bitte kein leeres Komma verwenden (z. B. 1-3, 5).');
  }

  for (const part of parts) {
    if (part.includes('-')) {
      const bounds = part.split('-').map((n) => n.trim());
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
        throw new Error(
          `Ungültiger Seitenbereich „${part}“ – bitte nur Zahlen im Format „Start-Ende“ (z. B. 1-3) eingeben.`
        );
      }
      const startRaw = parseInt(bounds[0], 10);
      const endRaw = parseInt(bounds[1], 10);
      if (startRaw < 1 || startRaw > maxPages || endRaw < 1 || endRaw > maxPages) {
        throw new Error(
          `Seitenbereich „${part}“ liegt außerhalb der vorhandenen Seiten (1–${maxPages}).`
        );
      }
      const start = Math.min(startRaw, endRaw);
      const end = Math.max(startRaw, endRaw);
      for (let p = start; p <= end; p++) {
        indices.add(p - 1);
      }
    } else {
      if (!/^\d+$/.test(part)) {
        throw new Error(
          `Ungültige Eingabe „${part}“ – bitte nur Seitenzahlen, Kommas und Bindestriche verwenden.`
        );
      }
      const pageNum = parseInt(part, 10);
      if (pageNum < 1 || pageNum > maxPages) {
        throw new Error(`Seite ${pageNum} existiert nicht (Dokument hat 1–${maxPages} Seiten).`);
      }
      indices.add(pageNum - 1);
    }
  }

  if (indices.size === 0) {
    throw new Error('Keine gültigen Seiten ausgewählt.');
  }
  return Array.from(indices).sort((a, b) => a - b);
}

export async function splitPdfBytes(
  pdfBytes: Uint8Array,
  mode: 'single-pages' | 'range',
  rangeString = ''
): Promise<{ nameSuffix: string; bytes: Uint8Array }[]> {
  const srcDoc = await PDFDocument.load(pdfBytes);
  const totalPages = srcDoc.getPageCount();

  if (mode === 'single-pages') {
    const outputs: { nameSuffix: string; bytes: Uint8Array }[] = [];
    for (let i = 0; i < totalPages; i++) {
      const outDoc = await PDFDocument.create();
      const [copied] = await outDoc.copyPages(srcDoc, [i]);
      outDoc.addPage(copied);
      outputs.push({
        nameSuffix: `_Seite_${i + 1}`,
        bytes: await outDoc.save(),
      });
    }
    return outputs;
  }

  const selectedIndices = parsePageRanges(rangeString, totalPages);
  const outDoc = await PDFDocument.create();
  const copiedPages = await outDoc.copyPages(srcDoc, selectedIndices);
  for (const page of copiedPages) {
    outDoc.addPage(page);
  }
  return [
    {
      nameSuffix: `_Auszug`,
      bytes: await outDoc.save(),
    },
  ];
}

export async function splitPdfMultiRangeBytes(
  pdfBytes: Uint8Array,
  ranges: string[],
  combineIntoOne: boolean
): Promise<{ nameSuffix: string; bytes: Uint8Array }[]> {
  const cleanRanges = ranges.map((r) => r.trim()).filter(Boolean);
  if (cleanRanges.length === 0) {
    throw new Error('Bitte gib mindestens einen gültigen Seitenbereich an.');
  }

  const srcDoc = await PDFDocument.load(pdfBytes);
  const totalPages = srcDoc.getPageCount();
  const parsedGroups = cleanRanges.map((r) => parsePageRanges(r, totalPages));

  if (combineIntoOne) {
    const outDoc = await PDFDocument.create();
    for (const group of parsedGroups) {
      const copied = await outDoc.copyPages(srcDoc, group);
      for (const page of copied) {
        outDoc.addPage(page);
      }
    }
    return [
      {
        nameSuffix: `_Bereiche`,
        bytes: await outDoc.save(),
      },
    ];
  }

  const outputs: { nameSuffix: string; bytes: Uint8Array }[] = [];
  for (let i = 0; i < parsedGroups.length; i++) {
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(srcDoc, parsedGroups[i]);
    for (const page of copied) {
      outDoc.addPage(page);
    }
    outputs.push({
      nameSuffix: `_Bereich_${i + 1}`,
      bytes: await outDoc.save(),
    });
  }
  return outputs;
}

export async function mergePdfBytes(files: Uint8Array[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const bytes of files) {
    const doc = await PDFDocument.load(bytes);
    const copied = await merged.copyPages(doc, doc.getPageIndices());
    for (const page of copied) {
      merged.addPage(page);
    }
  }
  return await merged.save();
}

export async function rotatePdfBytes(
  pdfBytes: Uint8Array,
  addDegrees: 90 | 180 | 270,
  rangeString = ''
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const total = doc.getPageCount();
  const targetIndices = parsePageRanges(rangeString, total);

  for (const idx of targetIndices) {
    const page = doc.getPage(idx);
    const currentAngle = page.getRotation().angle;
    page.setRotation(degrees((currentAngle + addDegrees) % 360));
  }
  return await doc.save();
}

export async function rotatePdfPerPageBytes(
  pdfBytes: Uint8Array,
  addedDegreesPerPage: number[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const total = doc.getPageCount();

  for (let idx = 0; idx < total; idx++) {
    const rawDelta = addedDegreesPerPage[idx] ?? 0;
    const normalizedDelta = ((rawDelta % 360) + 360) % 360;
    if (normalizedDelta === 0) continue;
    const page = doc.getPage(idx);
    const currentAngle = page.getRotation().angle;
    page.setRotation(degrees((currentAngle + normalizedDelta) % 360));
  }
  return await doc.save();
}

export async function cropPdfBytes(
  pdfBytes: Uint8Array,
  marginsPt: { top: number; right: number; bottom: number; left: number }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const pages = doc.getPages();

  for (const page of pages) {
    const box = page.getCropBox() || page.getMediaBox();
    const newX = box.x + Math.max(0, marginsPt.left);
    const newY = box.y + Math.max(0, marginsPt.bottom);
    const newW = Math.max(36, box.width - Math.max(0, marginsPt.left) - Math.max(0, marginsPt.right));
    const newH = Math.max(36, box.height - Math.max(0, marginsPt.top) - Math.max(0, marginsPt.bottom));
    page.setCropBox(newX, newY, newW, newH);
    page.setMediaBox(newX, newY, newW, newH);
  }
  return await doc.save();
}

export async function addPageNumbersBytes(
  pdfBytes: Uint8Array,
  options: {
    position: 'bottom-center' | 'bottom-right' | 'top-center';
    format: 'number' | 'of';
    startAt: number;
    fontSize: number;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((page, index) => {
    const { width, height } = page.getSize();
    const num = index + options.startAt;
    const label =
      options.format === 'of'
        ? `Seite ${num} von ${total + options.startAt - 1}`
        : `${num}`;
    const textWidth = font.widthOfTextAtSize(label, options.fontSize);

    let x = (width - textWidth) / 2;
    let y = 24;

    if (options.position === 'bottom-right') {
      x = Math.max(24, width - textWidth - 28);
      y = 24;
    } else if (options.position === 'top-center') {
      x = (width - textWidth) / 2;
      y = Math.max(24, height - 32);
    }

    page.drawText(sanitizeWinAnsiText(label), {
      x,
      y,
      size: options.fontSize,
      font,
      color: rgb(0.15, 0.2, 0.28),
    });
  });

  return await doc.save();
}

export async function imagesToPdfBytes(
  images: { bytes: Uint8Array; mimeType: 'image/jpeg' | 'image/png' }[],
  pageMode: 'fit-a4' | 'original'
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const A4_W = 595.28;
  const A4_H = 841.89;

  for (const item of images) {
    const embedded =
      item.mimeType === 'image/png'
        ? await doc.embedPng(item.bytes)
        : await doc.embedJpg(item.bytes);

    if (pageMode === 'original') {
      const page = doc.addPage([embedded.width, embedded.height]);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: embedded.width,
        height: embedded.height,
      });
    } else {
      const isLandscape = embedded.width > embedded.height;
      const pageW = isLandscape ? A4_H : A4_W;
      const pageH = isLandscape ? A4_W : A4_H;
      const margin = 24;
      const maxW = pageW - margin * 2;
      const maxH = pageH - margin * 2;
      const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      const page = doc.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  return await doc.save();
}

export async function signPdfBytes(
  pdfBytes: Uint8Array,
  signaturePngBytes: Uint8Array,
  placement: {
    pageIndex: number;
    xPercent: number;
    yPercent: number;
    widthPercent: number;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const pages = doc.getPages();
  const targetPage = pages[Math.max(0, Math.min(placement.pageIndex, pages.length - 1))];
  const { width, height } = targetPage.getSize();
  const sigImg = await doc.embedPng(signaturePngBytes);

  const drawW = width * Math.max(0.05, Math.min(0.8, placement.widthPercent));
  const drawH = drawW * (sigImg.height / sigImg.width);
  const x = Math.max(0, Math.min(width - drawW, placement.xPercent * width));
  // PDF Y ist von unten gemessen; yPercent ist von oben
  const yFromTop = placement.yPercent * height;
  const y = Math.max(0, Math.min(height - drawH, height - yFromTop - drawH));

  targetPage.drawImage(sigImg, {
    x,
    y,
    width: drawW,
    height: drawH,
  });

  return await doc.save();
}

/**
 * Hilfsfunktion zum Umbrechen von Textzeilen innerhalb einer maximalen Breite.
 */
function wrapTextLines(
  text: string,
  maxWidth: number,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>,
  fontSize: number
): string[] {
  const paragraphs = sanitizeWinAnsiText(text).split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine) lines.push(currentLine);
  }
  return lines;
}

/**
 * Export-Logik für „PDF bearbeiten“:
 * Berechnet pro Seite die Bounding-Box aller Textfelder (inkl. Randüberschreitungen).
 * Bei Überstand wird eine größere Zielseite erstellt, die Originalseite sauber per
 * `embedPage()` mit positivem X/Y-Offset gezeichnet und anschließend alle Textfelder
 * exakt positioniert – so entstehen niemals abgeschnittene negative Koordinaten.
 */
function buildStarSvgPath(w: number, h: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const outerR = Math.min(w, h) * 0.48;
  const innerR = outerR * 0.42;
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + r * Math.cos(angle);
    const py = cy + r * Math.sin(angle);
    points.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`);
  }
  return `${points.join(' ')} Z`;
}

function drawShapeAnnotations(
  targetPage: ReturnType<PDFDocument['addPage']>,
  shapes: PdfShapeAnnotation[],
  originX: number,
  pdfTopY: number,
  extraTop: number
) {
  const toPdfX = (xPt: number) => originX + xPt;
  const toPdfY = (yPt: number) => pdfTopY - (yPt + extraTop);

  for (const shape of shapes) {
    const color = hexToRgbColor(shape.color);
    const sw = Math.max(0.75, shape.strokeWidth ?? 2);
    const minX = Math.min(shape.x1Pt, shape.x2Pt);
    const maxX = Math.max(shape.x1Pt, shape.x2Pt);
    const minY = Math.min(shape.y1Pt, shape.y2Pt);
    const maxY = Math.max(shape.y1Pt, shape.y2Pt);
    const w = Math.max(4, maxX - minX);
    const h = Math.max(4, maxY - minY);
    const isFilled = Boolean(shape.filled);

    switch (shape.kind) {
      case 'rect':
        targetPage.drawRectangle({
          x: toPdfX(minX),
          y: toPdfY(maxY),
          width: w,
          height: h,
          ...(isFilled ? { color, opacity: 0.2 } : {}),
          borderColor: color,
          borderWidth: sw,
          borderOpacity: 1,
        });
        break;
      case 'highlight':
        targetPage.drawRectangle({
          x: toPdfX(minX),
          y: toPdfY(maxY),
          width: w,
          height: h,
          color,
          opacity: 0.32,
        });
        break;
      case 'circle':
        targetPage.drawEllipse({
          x: toPdfX((minX + maxX) / 2),
          y: toPdfY((minY + maxY) / 2),
          xScale: w / 2,
          yScale: h / 2,
          ...(isFilled ? { color, opacity: 0.2 } : {}),
          borderColor: color,
          borderWidth: sw,
          borderOpacity: 1,
        });
        break;
      case 'triangle': {
        const path = `M ${(w / 2).toFixed(2)} 0 L ${w.toFixed(2)} ${h.toFixed(2)} L 0 ${h.toFixed(2)} Z`;
        targetPage.drawSvgPath(path, {
          x: toPdfX(minX),
          y: toPdfY(minY),
          ...(isFilled ? { color, opacity: 0.2 } : {}),
          borderColor: color,
          borderWidth: sw,
          borderOpacity: 1,
        });
        break;
      }
      case 'diamond': {
        const path = `M ${(w / 2).toFixed(2)} 0 L ${w.toFixed(2)} ${(h / 2).toFixed(2)} L ${(w / 2).toFixed(2)} ${h.toFixed(2)} L 0 ${(h / 2).toFixed(2)} Z`;
        targetPage.drawSvgPath(path, {
          x: toPdfX(minX),
          y: toPdfY(minY),
          ...(isFilled ? { color, opacity: 0.2 } : {}),
          borderColor: color,
          borderWidth: sw,
          borderOpacity: 1,
        });
        break;
      }
      case 'star': {
        const path = buildStarSvgPath(w, h);
        targetPage.drawSvgPath(path, {
          x: toPdfX(minX),
          y: toPdfY(minY),
          ...(isFilled ? { color, opacity: 0.28 } : {}),
          borderColor: color,
          borderWidth: sw,
          borderOpacity: 1,
        });
        break;
      }
      case 'check': {
        const p1 = { x: toPdfX(minX + 0.16 * w), y: toPdfY(minY + 0.54 * h) };
        const p2 = { x: toPdfX(minX + 0.42 * w), y: toPdfY(minY + 0.82 * h) };
        const p3 = { x: toPdfX(minX + 0.86 * w), y: toPdfY(minY + 0.18 * h) };
        targetPage.drawLine({
          start: p1,
          end: p2,
          thickness: sw,
          color,
          lineCap: LineCapStyle.Round,
        });
        targetPage.drawLine({
          start: p2,
          end: p3,
          thickness: sw,
          color,
          lineCap: LineCapStyle.Round,
        });
        break;
      }
      case 'cross': {
        const padX = 0.15 * w;
        const padY = 0.15 * h;
        targetPage.drawLine({
          start: { x: toPdfX(minX + padX), y: toPdfY(minY + padY) },
          end: { x: toPdfX(maxX - padX), y: toPdfY(maxY - padY) },
          thickness: sw,
          color,
          lineCap: LineCapStyle.Round,
        });
        targetPage.drawLine({
          start: { x: toPdfX(minX + padX), y: toPdfY(maxY - padY) },
          end: { x: toPdfX(maxX - padX), y: toPdfY(minY + padY) },
          thickness: sw,
          color,
          lineCap: LineCapStyle.Round,
        });
        break;
      }
      case 'question': {
        const qPath = `M ${(0.28 * w).toFixed(2)} ${(0.3 * h).toFixed(2)} C ${(0.28 * w).toFixed(2)} ${(0.08 * h).toFixed(2)}, ${(0.74 * w).toFixed(2)} ${(0.08 * h).toFixed(2)}, ${(0.74 * w).toFixed(2)} ${(0.3 * h).toFixed(2)} C ${(0.74 * w).toFixed(2)} ${(0.48 * h).toFixed(2)}, ${(0.5 * w).toFixed(2)} ${(0.46 * h).toFixed(2)}, ${(0.5 * w).toFixed(2)} ${(0.64 * h).toFixed(2)}`;
        targetPage.drawSvgPath(qPath, {
          x: toPdfX(minX),
          y: toPdfY(minY),
          borderColor: color,
          borderWidth: sw,
          borderLineCap: LineCapStyle.Round,
        });
        targetPage.drawCircle({
          x: toPdfX(minX + 0.5 * w),
          y: toPdfY(minY + 0.84 * h),
          size: Math.max(1.2, sw * 0.65),
          color,
        });
        break;
      }
      case 'exclamation': {
        targetPage.drawLine({
          start: { x: toPdfX(minX + 0.5 * w), y: toPdfY(minY + 0.14 * h) },
          end: { x: toPdfX(minX + 0.5 * w), y: toPdfY(minY + 0.64 * h) },
          thickness: sw,
          color,
          lineCap: LineCapStyle.Round,
        });
        targetPage.drawCircle({
          x: toPdfX(minX + 0.5 * w),
          y: toPdfY(minY + 0.84 * h),
          size: Math.max(1.2, sw * 0.65),
          color,
        });
        break;
      }
      case 'line':
        targetPage.drawLine({
          start: { x: toPdfX(shape.x1Pt), y: toPdfY(shape.y1Pt) },
          end: { x: toPdfX(shape.x2Pt), y: toPdfY(shape.y2Pt) },
          thickness: sw,
          color,
          lineCap: LineCapStyle.Round,
        });
        break;
      case 'arrow': {
        const sx1 = toPdfX(shape.x1Pt);
        const sy1 = toPdfY(shape.y1Pt);
        const sx2 = toPdfX(shape.x2Pt);
        const sy2 = toPdfY(shape.y2Pt);
        targetPage.drawLine({
          start: { x: sx1, y: sy1 },
          end: { x: sx2, y: sy2 },
          thickness: sw,
          color,
          lineCap: LineCapStyle.Round,
        });
        const angle = Math.atan2(sy2 - sy1, sx2 - sx1);
        const headLen = Math.max(7, sw * 3.2);
        targetPage.drawLine({
          start: { x: sx2, y: sy2 },
          end: {
            x: sx2 - headLen * Math.cos(angle - Math.PI / 6),
            y: sy2 - headLen * Math.sin(angle - Math.PI / 6),
          },
          thickness: sw,
          color,
          lineCap: LineCapStyle.Round,
        });
        targetPage.drawLine({
          start: { x: sx2, y: sy2 },
          end: {
            x: sx2 - headLen * Math.cos(angle + Math.PI / 6),
            y: sy2 - headLen * Math.sin(angle + Math.PI / 6),
          },
          thickness: sw,
          color,
          lineCap: LineCapStyle.Round,
        });
        break;
      }
    }
  }
}

export async function exportEditedPdfBytes(
  pdfBytes: Uint8Array,
  annotations: PdfTextBoxAnnotation[],
  shapes: PdfShapeAnnotation[] = []
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes);
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);

  const pageCount = srcDoc.getPageCount();
  const PADDING_PT = 24;

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
    const srcPage = srcDoc.getPage(pageIndex);
    const { width: origW, height: origH } = srcPage.getSize();
    const pageAnnots = annotations.filter(
      (a) => a.pageIndex === pageIndex && a.text.trim().length > 0
    );
    const pageShapes = shapes.filter((s) => s.pageIndex === pageIndex);

    // Bounding-Box in Top-Left-Koordinaten berechnen
    let minX = 0;
    let minYTop = 0;
    let maxX = origW;
    let maxYBottom = origH;

    const preparedAnnots = pageAnnots.map((annot) => {
      const lines = wrapTextLines(annot.text, Math.max(40, annot.widthPt), font, annot.fontSize);
      const lineHeightFactor =
        typeof annot.lineHeight === 'number' && Number.isFinite(annot.lineHeight) && annot.lineHeight > 0
          ? annot.lineHeight
          : 1.3;
      const lineHeight = annot.fontSize * lineHeightFactor;
      const boxHeight = Math.max(lineHeight, lines.length * lineHeight + 6);

      if (annot.xPt < minX) minX = annot.xPt - PADDING_PT;
      if (annot.yPt < minYTop) minYTop = annot.yPt - PADDING_PT;
      if (annot.xPt + annot.widthPt > maxX) maxX = annot.xPt + annot.widthPt + PADDING_PT;
      if (annot.yPt + boxHeight > maxYBottom) maxYBottom = annot.yPt + boxHeight + PADDING_PT;

      return { annot, lines, lineHeight };
    });

    for (const shape of pageShapes) {
      const sMinX = Math.min(shape.x1Pt, shape.x2Pt);
      const sMaxX = Math.max(shape.x1Pt, shape.x2Pt);
      const sMinY = Math.min(shape.y1Pt, shape.y2Pt);
      const sMaxY = Math.max(shape.y1Pt, shape.y2Pt);
      if (sMinX < minX) minX = sMinX - PADDING_PT;
      if (sMinY < minYTop) minYTop = sMinY - PADDING_PT;
      if (sMaxX > maxX) maxX = sMaxX + PADDING_PT;
      if (sMaxY > maxYBottom) maxYBottom = sMaxY + PADDING_PT;
    }

    const extraLeft = minX < 0 ? Math.abs(minX) : 0;
    const extraTop = minYTop < 0 ? Math.abs(minYTop) : 0;
    const extraRight = maxX > origW ? maxX - origW : 0;
    const extraBottom = maxYBottom > origH ? maxYBottom - origH : 0;

    const needsExpansion =
      extraLeft > 0 || extraTop > 0 || extraRight > 0 || extraBottom > 0;

    let targetPage;

    if (!needsExpansion) {
      const [copied] = await outDoc.copyPages(srcDoc, [pageIndex]);
      targetPage = outDoc.addPage(copied);
    } else {
      const newW = origW + extraLeft + extraRight;
      const newH = origH + extraTop + extraBottom;
      targetPage = outDoc.addPage([newW, newH]);

      // Weißen Papierhintergrund für erweiterte Ränder zeichnen
      targetPage.drawRectangle({
        x: 0,
        y: 0,
        width: newW,
        height: newH,
        color: rgb(1, 1, 1),
      });

      const embeddedPage = await outDoc.embedPage(srcPage);
      // PDF Y=0 ist unten -> extraBottom schiebt die Originalseite nach oben
      targetPage.drawPage(embeddedPage, {
        x: extraLeft,
        y: extraBottom,
        width: origW,
        height: origH,
      });

      // Dezente gestrichelte Ursprungskante markieren (sehr fein)
      targetPage.drawRectangle({
        x: extraLeft,
        y: extraBottom,
        width: origW,
        height: origH,
        borderColor: rgb(0.82, 0.85, 0.9),
        borderWidth: 0.5,
      });
    }

    const targetHeight = targetPage.getHeight();

    // Formen & Markierungen einzeichnen
    drawShapeAnnotations(targetPage, pageShapes, extraLeft, targetHeight, extraTop);

    // Textfelder exakt einzeichnen
    for (const { annot, lines, lineHeight } of preparedAnnots) {
      const drawX = annot.xPt + extraLeft;
      // Von oben gemessene Koordinate in PDF-Unten-Koordinate umrechnen
      const topInTarget = annot.yPt + extraTop;
      const color = hexToRgbColor(annot.color);

      lines.forEach((line, idx) => {
        const baselineY = targetHeight - (topInTarget + annot.fontSize + idx * lineHeight);
        if (line.length > 0) {
          targetPage.drawText(line, {
            x: drawX,
            y: baselineY,
            size: annot.fontSize,
            font,
            color,
          });
        }
      });
    }
  }

  return await outDoc.save();
}

interface LaidOutToken {
  text: string;
  xOffset: number;
  width: number;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  colorHex?: string;
  highlightHex?: string;
  anchorId?: string;
}

interface LaidOutLine {
  yOffsetFromTop: number;
  lineHeight: number;
  fontSize: number;
  tokens: LaidOutToken[];
}

function layoutCompanionBlocksForWidth(
  blocks: CompanionBlock[],
  contentWidth: number,
  fonts: {
    regular: Awaited<ReturnType<PDFDocument['embedFont']>>;
    bold: Awaited<ReturnType<PDFDocument['embedFont']>>;
    italic: Awaited<ReturnType<PDFDocument['embedFont']>>;
    boldItalic: Awaited<ReturnType<PDFDocument['embedFont']>>;
  },
  bodyLineHeightFactor = 1.45
): { lines: LaidOutLine[]; totalContentHeight: number; anchorLineYTop: Map<string, number> } {
  const lines: LaidOutLine[] = [];
  const anchorLineYTop = new Map<string, number>();
  let cursorY = 0;

  const pickFont = (bold: boolean, italic: boolean) => {
    if (bold && italic) return fonts.boldItalic;
    if (bold) return fonts.bold;
    if (italic) return fonts.italic;
    return fonts.regular;
  };

  for (const block of blocks) {
    const isH1 = block.type === 'h1';
    const isH2 = block.type === 'h2';
    const isList = block.type === 'ul-li' || block.type === 'ol-li';
    const fontSize = isH1 ? 15 : isH2 ? 12.5 : 10.5;
    const factor = isH1 || isH2 ? 1.35 : bodyLineHeightFactor;
    const lineHeight = fontSize * factor;
    const level = Math.max(0, block.indentLevel ?? 0);
    const baseIndent = level * 14;
    const wrapIndent = baseIndent + (isList ? 14 : 0);

    // Block in Wort-Tokens zerlegen
    const rawTokens: {
      text: string;
      bold: boolean;
      italic: boolean;
      underline: boolean;
      colorHex?: string;
      highlightHex?: string;
      anchorId?: string;
    }[] = [];

    if (isList) {
      const prefix = block.type === 'ol-li' ? `${block.indexInList || 1}. ` : '- ';
      rawTokens.push({
        text: prefix,
        bold: false,
        italic: false,
        underline: false,
      });
    }

    for (const run of block.runs) {
      const clean = sanitizeWinAnsiText(run.text);
      const parts = clean.split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        rawTokens.push({
          text: part,
          bold: !!(run.bold || isH1 || isH2),
          italic: !!run.italic,
          underline: !!run.underline,
          colorHex: run.color,
          highlightHex: run.highlightColor,
          anchorId: run.anchorId,
        });
      }
    }

    let currentLineTokens: LaidOutToken[] = [];
    let currentX = baseIndent;

    const flushLine = () => {
      const yTop = cursorY;
      lines.push({
        yOffsetFromTop: yTop,
        lineHeight,
        fontSize,
        tokens: currentLineTokens,
      });
      for (const tok of currentLineTokens) {
        if (tok.anchorId && !anchorLineYTop.has(tok.anchorId)) {
          anchorLineYTop.set(tok.anchorId, yTop + lineHeight * 0.5);
        }
      }
      cursorY += lineHeight;
      currentLineTokens = [];
      currentX = wrapIndent;
    };

    for (const tok of rawTokens) {
      if (tok.text === '\n') {
        flushLine();
        continue;
      }
      const f = pickFont(tok.bold, tok.italic);
      const w = f.widthOfTextAtSize(tok.text, fontSize);
      const isWhitespace = /^\s+$/.test(tok.text);

      if (!isWhitespace && currentX + w > contentWidth && currentLineTokens.length > 0) {
        flushLine();
      }
      if (isWhitespace && currentLineTokens.length === 0) {
        continue;
      }

      currentLineTokens.push({
        text: tok.text,
        xOffset: currentX,
        width: w,
        fontSize,
        bold: tok.bold,
        italic: tok.italic,
        underline: tok.underline,
        colorHex: tok.colorHex,
        highlightHex: tok.highlightHex,
        anchorId: tok.anchorId,
      });
      currentX += w;
    }

    if (currentLineTokens.length > 0 || block.runs.length === 0) {
      flushLine();
    }

    cursorY += isH1 ? 6 : isH2 ? 4 : 4;
  }

  return {
    lines,
    totalContentHeight: Math.max(40, cursorY),
    anchorLineYTop,
  };
}

/**
 * Export-Logik für „PDF bearbeiten“ MIT Begleitdokument:
 * Jede Seite erhält links die dazugehörige Begleitdokument-Seite komplett
 * (wächst bei Bedarf nach unten mit), rechts das PDF inkl. Randnotizen,
 * sowie Vektor-Bézier-Pfeile von der jeweiligen Wort-Zeile zum PDF-Zielpunkt.
 */
export async function exportEditedPdfWithCompanionBytes(
  pdfBytes: Uint8Array,
  annotations: PdfTextBoxAnnotation[],
  companionPagesBlocks: CompanionBlock[][],
  arrows: CompanionArrowLink[],
  companionLineHeight?: number,
  shapes: PdfShapeAnnotation[] = [],
  companionWidthPt?: number
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes);
  const outDoc = await PDFDocument.create();

  const regular = await outDoc.embedFont(StandardFonts.Helvetica);
  const bold = await outDoc.embedFont(StandardFonts.HelveticaBold);
  const italic = await outDoc.embedFont(StandardFonts.HelveticaOblique);
  const boldItalic = await outDoc.embedFont(StandardFonts.HelveticaBoldOblique);

  const pickFont = (b: boolean, i: boolean) => {
    if (b && i) return boldItalic;
    if (b) return bold;
    if (i) return italic;
    return regular;
  };

  const pageCount = srcDoc.getPageCount();
  const PADDING_PT = 24;
  const OUTER_MARGIN = 24;
  const COMPANION_W =
    typeof companionWidthPt === 'number' && Number.isFinite(companionWidthPt)
      ? Math.max(160, Math.min(1200, companionWidthPt))
      : 320;
  const COMPANION_PAD = 18;
  const COMPANION_HEADER_H = 26;
  const GUTTER_GAP = 48;

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
    const srcPage = srcDoc.getPage(pageIndex);
    const { width: origW, height: origH } = srcPage.getSize();
    const pageAnnots = annotations.filter(
      (a) => a.pageIndex === pageIndex && a.text.trim().length > 0
    );
    const pageShapes = shapes.filter((s) => s.pageIndex === pageIndex);

    // 1) Rechte PDF-Block-Bounding-Box (inkl. Randnotizen & Formen)
    let minX = 0;
    let minYTop = 0;
    let maxX = origW;
    let maxYBottom = origH;

    const preparedAnnots = pageAnnots.map((annot) => {
      const lines = wrapTextLines(annot.text, Math.max(40, annot.widthPt), regular, annot.fontSize);
      const lineHeightFactor =
        typeof annot.lineHeight === 'number' && Number.isFinite(annot.lineHeight) && annot.lineHeight > 0
          ? annot.lineHeight
          : 1.3;
      const lineHeight = annot.fontSize * lineHeightFactor;
      const boxHeight = Math.max(lineHeight, lines.length * lineHeight + 6);

      if (annot.xPt < minX) minX = annot.xPt - PADDING_PT;
      if (annot.yPt < minYTop) minYTop = annot.yPt - PADDING_PT;
      if (annot.xPt + annot.widthPt > maxX) maxX = annot.xPt + annot.widthPt + PADDING_PT;
      if (annot.yPt + boxHeight > maxYBottom) maxYBottom = annot.yPt + boxHeight + PADDING_PT;

      return { annot, lines, lineHeight };
    });

    for (const shape of pageShapes) {
      const sMinX = Math.min(shape.x1Pt, shape.x2Pt);
      const sMaxX = Math.max(shape.x1Pt, shape.x2Pt);
      const sMinY = Math.min(shape.y1Pt, shape.y2Pt);
      const sMaxY = Math.max(shape.y1Pt, shape.y2Pt);
      if (sMinX < minX) minX = sMinX - PADDING_PT;
      if (sMinY < minYTop) minYTop = sMinY - PADDING_PT;
      if (sMaxX > maxX) maxX = sMaxX + PADDING_PT;
      if (sMaxY > maxYBottom) maxYBottom = sMaxY + PADDING_PT;
    }

    const extraLeft = minX < 0 ? Math.abs(minX) : 0;
    const extraTop = minYTop < 0 ? Math.abs(minYTop) : 0;
    const extraRight = maxX > origW ? maxX - origW : 0;
    const extraBottom = maxYBottom > origH ? maxYBottom - origH : 0;

    const pdfBlockW = origW + extraLeft + extraRight;
    const pdfBlockH = origH + extraTop + extraBottom;

    // 2) Linke Begleitdokument-Seite komplett layouten
    const pageBlocks = companionPagesBlocks[pageIndex] || [];
    const compFactor =
      typeof companionLineHeight === 'number' &&
      Number.isFinite(companionLineHeight) &&
      companionLineHeight > 0
        ? companionLineHeight
        : 1.45;
    const layout = layoutCompanionBlocksForWidth(
      pageBlocks,
      COMPANION_W - COMPANION_PAD * 2,
      { regular, bold, italic, boldItalic },
      compFactor
    );
    const companionBoxH = Math.max(
      origH,
      COMPANION_HEADER_H + COMPANION_PAD * 2 + layout.totalContentHeight
    );

    // 3) Gesamte Zielseite erstellen (wächst bei langem Begleittext automatisch nach unten!)
    const totalW = OUTER_MARGIN + COMPANION_W + GUTTER_GAP + pdfBlockW + OUTER_MARGIN;
    const totalH = OUTER_MARGIN + Math.max(pdfBlockH, companionBoxH) + OUTER_MARGIN;
    const targetPage = outDoc.addPage([totalW, totalH]);

    // Heller Arbeitsflächen-Hintergrund
    targetPage.drawRectangle({
      x: 0,
      y: 0,
      width: totalW,
      height: totalH,
      color: rgb(0.97, 0.98, 0.99),
    });

    // Linke Begleitdokument-Kachel (oben ausgerichtet, reicht bis nach unten)
    const compLeftX = OUTER_MARGIN;
    const compTopYFromBottom = totalH - OUTER_MARGIN;
    const compBottomY = compTopYFromBottom - companionBoxH;

    targetPage.drawRectangle({
      x: compLeftX,
      y: compBottomY,
      width: COMPANION_W,
      height: companionBoxH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.8, 0.84, 0.9),
      borderWidth: 1,
    });

    targetPage.drawText(`Begleitdokument - Seite ${pageIndex + 1}`, {
      x: compLeftX + COMPANION_PAD,
      y: compTopYFromBottom - 18,
      size: 9,
      font: bold,
      color: rgb(0.39, 0.45, 0.55),
    });

    targetPage.drawLine({
      start: { x: compLeftX + COMPANION_PAD, y: compTopYFromBottom - COMPANION_HEADER_H },
      end: { x: compLeftX + COMPANION_W - COMPANION_PAD, y: compTopYFromBottom - COMPANION_HEADER_H },
      thickness: 0.5,
      color: rgb(0.89, 0.91, 0.94),
    });

    const contentStartYFromBottom = compTopYFromBottom - COMPANION_HEADER_H - COMPANION_PAD;

    for (const line of layout.lines) {
      const baselineY = contentStartYFromBottom - line.yOffsetFromTop - line.fontSize;
      for (const tok of line.tokens) {
        const drawX = compLeftX + COMPANION_PAD + tok.xOffset;

        if (tok.highlightHex) {
          targetPage.drawRectangle({
            x: drawX,
            y: baselineY - 2,
            width: tok.width,
            height: tok.fontSize * 1.15,
            color: hexToRgbColor(tok.highlightHex),
          });
        } else if (tok.anchorId) {
          targetPage.drawRectangle({
            x: drawX,
            y: baselineY - 2,
            width: tok.width,
            height: tok.fontSize * 1.15,
            color: rgb(0.86, 0.92, 0.99),
          });
        }

        const f = pickFont(tok.bold, tok.italic);
        targetPage.drawText(tok.text, {
          x: drawX,
          y: baselineY,
          size: tok.fontSize,
          font: f,
          color: tok.colorHex ? hexToRgbColor(tok.colorHex) : rgb(0.09, 0.13, 0.2),
        });

        if (tok.underline || tok.anchorId) {
          targetPage.drawLine({
            start: { x: drawX, y: baselineY - 2 },
            end: { x: drawX + tok.width, y: baselineY - 2 },
            thickness: tok.anchorId ? 1.1 : 0.7,
            color: tok.anchorId ? rgb(0.15, 0.39, 0.92) : rgb(0.09, 0.13, 0.2),
          });
        }
      }
    }

    // 4) Rechten PDF-Block (oben bündig zum Begleitdokument) einbetten
    const pdfBlockLeftX = OUTER_MARGIN + COMPANION_W + GUTTER_GAP;
    const pdfBlockTopY = totalH - OUTER_MARGIN;
    const pdfBlockBottomY = pdfBlockTopY - pdfBlockH;

    targetPage.drawRectangle({
      x: pdfBlockLeftX,
      y: pdfBlockBottomY,
      width: pdfBlockW,
      height: pdfBlockH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.85, 0.88, 0.92),
      borderWidth: 0.75,
    });

    const embeddedPage = await outDoc.embedPage(srcPage);
    const originX = pdfBlockLeftX + extraLeft;
    const originBottomY = pdfBlockBottomY + extraBottom;

    targetPage.drawPage(embeddedPage, {
      x: originX,
      y: originBottomY,
      width: origW,
      height: origH,
    });

    // Ursprungskante fein markieren, falls Randnotizen erweitert haben
    if (extraLeft > 0 || extraTop > 0 || extraRight > 0 || extraBottom > 0) {
      targetPage.drawRectangle({
        x: originX,
        y: originBottomY,
        width: origW,
        height: origH,
        borderColor: rgb(0.82, 0.85, 0.9),
        borderWidth: 0.5,
      });
    }

    // Formen & Markierungen im rechten Block einzeichnen
    drawShapeAnnotations(targetPage, pageShapes, originX, pdfBlockTopY, extraTop);

    // Klick-Textfelder im rechten Block einzeichnen
    for (const { annot, lines, lineHeight } of preparedAnnots) {
      const drawX = originX + annot.xPt;
      const topInPdfBlock = annot.yPt + extraTop;
      const color = hexToRgbColor(annot.color);

      lines.forEach((line, idx) => {
        const baselineY = pdfBlockTopY - (topInPdfBlock + annot.fontSize + idx * lineHeight);
        if (line.length > 0) {
          targetPage.drawText(line, {
            x: drawX,
            y: baselineY,
            size: annot.fontSize,
            font: regular,
            color,
          });
        }
      });
    }

    // 5) Vektor-Verbindungspfeile für diese Seite einzeichnen
    const pageArrows = arrows.filter(
      (a) => a.target.pageIndex === pageIndex && layout.anchorLineYTop.has(a.anchorId)
    );

    for (const arrow of pageArrows) {
      const lineYTop = layout.anchorLineYTop.get(arrow.anchorId)!;
      const x1 = compLeftX + COMPANION_W;
      const y1 = contentStartYFromBottom - lineYTop;

      const x2 = originX + arrow.target.xPercent * origW;
      const y2 = originBottomY + (1 - arrow.target.yPercent) * origH;

      const arrowColor = hexToRgbColor(arrow.color || '#1d4ed8');
      const dx = Math.max(24, Math.abs(x2 - x1) * 0.45);
      const cx1 = x1 + dx;
      const cy1 = y1;
      const cx2 = x2 - dx;
      const cy2 = y2;

      // Kubische Bézier-Kurve in 24 Segmenten
      const STEPS = 24;
      let prevX = x1;
      let prevY = y1;
      for (let s = 1; s <= STEPS; s++) {
        const t = s / STEPS;
        const mt = 1 - t;
        const px =
          mt * mt * mt * x1 +
          3 * mt * mt * t * cx1 +
          3 * mt * t * t * cx2 +
          t * t * t * x2;
        const py =
          mt * mt * mt * y1 +
          3 * mt * mt * t * cy1 +
          3 * mt * t * t * cy2 +
          t * t * t * y2;
        targetPage.drawLine({
          start: { x: prevX, y: prevY },
          end: { x: px, y: py },
          thickness: 1.5,
          color: arrowColor,
        });
        prevX = px;
        prevY = py;
      }

      // Startpunkt & Pfeilspitze am Ziel
      targetPage.drawCircle({
        x: x1,
        y: y1,
        size: 3,
        color: arrowColor,
      });

      const angle = Math.atan2(y2 - cy2, x2 - cx2);
      const headLen = 7;
      targetPage.drawLine({
        start: { x: x2, y: y2 },
        end: {
          x: x2 - headLen * Math.cos(angle - Math.PI / 6),
          y: y2 - headLen * Math.sin(angle - Math.PI / 6),
        },
        thickness: 1.6,
        color: arrowColor,
      });
      targetPage.drawLine({
        start: { x: x2, y: y2 },
        end: {
          x: x2 - headLen * Math.cos(angle + Math.PI / 6),
          y: y2 - headLen * Math.sin(angle + Math.PI / 6),
        },
        thickness: 1.6,
        color: arrowColor,
      });
    }
  }

  return await outDoc.save();
}
