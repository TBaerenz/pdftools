import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  rgb,
  StandardFonts,
  type PDFFont,
} from 'pdf-lib';
import type {
  PdfNotesProjectData,
  PdfNotesSemanticColorId,
} from '../../types/tools';
import { getSemanticColorPreset } from './constants';
import { htmlNotesToMarkdown } from './notesMarkdownExport';
import { formatPageLabel, formatPageRef } from './pageLabels';

const HIGHLIGHT_RGB: Record<PdfNotesSemanticColorId, [number, number, number]> = {
  yellow: [0.98, 0.8, 0.08],
  blue: [0.23, 0.51, 0.96],
  green: [0.06, 0.72, 0.5],
  red: [0.93, 0.27, 0.27],
  purple: [0.55, 0.36, 0.96],
};

function sanitizeForWinAnsi(text: string): string {
  // Häufige typografische Zeichen & Mathe-Symbole lesbar ersetzen, damit StandardFonts nicht fehlschlagen
  return text
    .replace(/[„“”]/g, '"')
    .replace(/[‚‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/→/g, '->')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≠/g, '!=')
    .replace(/≈/g, '~=')
    .replace(/±/g, '+/-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const safe = sanitizeForWinAnsi(text);
  const words = safe.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const base64 = dataUrl.split(',')[1];
    if (!base64) return null;
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/**
 * Exportiert das Original-PDF inklusive standardkonformer /Highlight-Annotationen
 * (kompatibel mit Adobe Acrobat, macOS Vorschau, Zotero, PDF.js) und optionalem
 * angehängtem Notiz- & Snapshot-Anhang.
 */
export async function exportNotesPdfBytes(
  project: Pick<
    PdfNotesProjectData,
    | 'pdfBytes'
    | 'pdfFileName'
    | 'metadata'
    | 'documentHtml'
    | 'pageNotesHtml'
    | 'highlights'
    | 'snapshots'
    | 'customColorLabels'
    | 'pageLabels'
  >,
  options: { includeAppendix: boolean }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(project.pdfBytes.slice(0), { ignoreEncryption: true });
  const pages = pdfDoc.getPages();

  // 1. Echte PDF-Standard-Highlight-Annotationen schreiben (/Subtype /Highlight + /QuadPoints)
  for (const hl of project.highlights) {
    const page = pages[hl.pageIndex];
    if (!page || hl.rects.length === 0) continue;

    const { width, height } = page.getSize();
    const colorTuple = HIGHLIGHT_RGB[hl.colorId] || HIGHLIGHT_RGB.yellow;
    const label =
      project.customColorLabels?.[hl.colorId] ||
      getSemanticColorPreset(hl.colorId).defaultLabel;

    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    const quadPoints: number[] = [];

    for (const r of hl.rects) {
      const x1 = r.xPercent * width;
      const x2 = (r.xPercent + r.widthPercent) * width;
      const yTop = height - r.yPercent * height;
      const yBottom = height - (r.yPercent + r.heightPercent) * height;

      minX = Math.min(minX, x1);
      minY = Math.min(minY, yBottom);
      maxX = Math.max(maxX, x2);
      maxY = Math.max(maxY, yTop);

      // PDF QuadPoints: top-left, top-right, bottom-left, bottom-right
      quadPoints.push(x1, yTop, x2, yTop, x1, yBottom, x2, yBottom);
    }

    const contentParts = [`[${label}] ${hl.text}`];
    if (hl.comment) contentParts.push(`Kommentar: ${hl.comment}`);
    if (hl.tags.length > 0) contentParts.push(hl.tags.map((t) => `#${t}`).join(' '));

    const annotDict = pdfDoc.context.obj({
      Type: PDFName.of('Annot'),
      Subtype: PDFName.of('Highlight'),
      Rect: pdfDoc.context.obj([
        PDFNumber.of(Number(minX.toFixed(2))),
        PDFNumber.of(Number(minY.toFixed(2))),
        PDFNumber.of(Number(maxX.toFixed(2))),
        PDFNumber.of(Number(maxY.toFixed(2))),
      ]),
      QuadPoints: pdfDoc.context.obj(quadPoints.map((v) => PDFNumber.of(Number(v.toFixed(2))))),
      C: pdfDoc.context.obj(colorTuple.map((v) => PDFNumber.of(v))),
      CA: PDFNumber.of(0.38),
      F: PDFNumber.of(4), // Print flag
      T: PDFString.of(sanitizeForWinAnsi(label)),
      Contents: PDFString.of(sanitizeForWinAnsi(contentParts.join('\n'))),
    });

    const annotRef = pdfDoc.context.register(annotDict);
    const existingAnnots = page.node.lookup(PDFName.of('Annots'));
    if (existingAnnots instanceof PDFArray) {
      existingAnnots.push(annotRef);
    } else {
      page.node.set(PDFName.of('Annots'), pdfDoc.context.obj([annotRef]));
    }
  }

  // 2. Optionaler strukturierter Notiz- & Snapshot-Anhang am Ende des PDFs
  if (options.includeAppendix) {
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    const PAGE_W = 595;
    const PAGE_H = 842;
    const MARGIN = 48;
    const MAX_W = PAGE_W - MARGIN * 2;

    let curPage = pdfDoc.addPage([PAGE_W, PAGE_H]);
    let y = PAGE_H - MARGIN;

    const ensureSpace = (needed: number) => {
      if (y - needed < MARGIN) {
        curPage = pdfDoc.addPage([PAGE_W, PAGE_H]);
        y = PAGE_H - MARGIN;
      }
    };

    const drawHeading = (text: string, size: number) => {
      ensureSpace(size + 16);
      y -= 8;
      curPage.drawText(sanitizeForWinAnsi(text), {
        x: MARGIN,
        y: y - size,
        size,
        font: fontBold,
        color: rgb(0.06, 0.09, 0.16),
      });
      y -= size + 10;
    };

    const drawParagraph = (text: string, size = 10, color = rgb(0.18, 0.24, 0.32), indent = 0) => {
      const wrapped = wrapText(text, fontRegular, size, MAX_W - indent);
      for (const line of wrapped) {
        ensureSpace(size + 6);
        curPage.drawText(line, {
          x: MARGIN + indent,
          y: y - size,
          size,
          font: fontRegular,
          color,
        });
        y -= size + 4;
      }
      y -= 4;
    };

    const title = project.metadata.title.trim() || project.pdfFileName.replace(/\.pdf$/i, '');
    drawHeading(`Notiz-Anhang: ${title}`, 16);

    const metaLine = [
      project.metadata.authors && `Autor(en): ${project.metadata.authors}`,
      project.metadata.year && `Jahr: ${project.metadata.year}`,
      project.metadata.doiOrSource && `Quelle: ${project.metadata.doiOrSource}`,
    ]
      .filter(Boolean)
      .join('  |  ');
    if (metaLine) {
      drawParagraph(metaLine, 9, rgb(0.39, 0.45, 0.55));
    }

    // Divider
    curPage.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_W - MARGIN, y },
      thickness: 0.75,
      color: rgb(0.8, 0.84, 0.9),
    });
    y -= 14;

    // Notizdokument-Text
    const docMd = htmlNotesToMarkdown(project.documentHtml, { includeInlineImages: false });
    if (docMd) {
      drawHeading('Notizen & Exzerpt', 13);
      for (const rawLine of docMd.split('\n')) {
        const line = rawLine.trim();
        if (!line) {
          y -= 4;
          continue;
        }
        if (line.startsWith('### ')) {
          drawHeading(line.slice(4), 10.5);
        } else if (line.startsWith('## ')) {
          drawHeading(line.slice(3), 11.5);
        } else if (line.startsWith('# ')) {
          drawHeading(line.slice(2), 12.5);
        } else if (line.startsWith('> ')) {
          drawParagraph(line.slice(2), 9.5, rgb(0.15, 0.25, 0.45), 14);
        } else {
          drawParagraph(line, 10);
        }
      }
    }

    // Seitenbezogene Notizen (Seiten-Sync-Modus)
    const nonEmptyPageNotes = project.pageNotesHtml
      .map((html, idx) => ({
        idx,
        md: htmlNotesToMarkdown(html, { includeInlineImages: false }),
      }))
      .filter((entry) => entry.md.length > 0);
    if (nonEmptyPageNotes.length > 0) {
      drawHeading('Seitenbezogene Notizen', 13);
      for (const entry of nonEmptyPageNotes) {
        drawHeading(`Seite ${formatPageLabel(entry.idx, project.pageLabels)}`, 10.5);
        for (const rawLine of entry.md.split('\n')) {
          const line = rawLine.trim();
          if (!line) {
            y -= 3;
            continue;
          }
          if (line.startsWith('> ')) {
            drawParagraph(line.slice(2), 9.5, rgb(0.15, 0.25, 0.45), 14);
          } else {
            drawParagraph(line, 10);
          }
        }
      }
    }

    // Markierungen
    if (project.highlights.length > 0) {
      drawHeading(`Markierungen & Zitate (${project.highlights.length})`, 13);
      const sorted = [...project.highlights].sort(
        (a, b) => a.pageIndex - b.pageIndex || a.createdAt - b.createdAt
      );
      for (const hl of sorted) {
        const label =
          project.customColorLabels?.[hl.colorId] ||
          getSemanticColorPreset(hl.colorId).defaultLabel;
        const c = HIGHLIGHT_RGB[hl.colorId] || HIGHLIGHT_RGB.yellow;
        drawParagraph(
          `[${formatPageRef(hl.pageIndex, project.pageLabels)} · ${label}]`,
          9,
          rgb(c[0] * 0.7, c[1] * 0.7, c[2] * 0.7)
        );
        drawParagraph(`"${hl.text}"`, 9.5, rgb(0.12, 0.16, 0.24), 10);
        if (hl.comment) {
          drawParagraph(`Kommentar: ${hl.comment}`, 9, rgb(0.35, 0.42, 0.52), 10);
        }
        if (hl.tags.length > 0) {
          drawParagraph(hl.tags.map((t) => `#${t}`).join(' '), 8.5, rgb(0.18, 0.38, 0.72), 10);
        }
        y -= 4;
      }
    }

    // Snapshots
    if (project.snapshots.length > 0) {
      drawHeading(`Snapshots (${project.snapshots.length})`, 13);
      for (const snap of [...project.snapshots].sort((a, b) => a.pageIndex - b.pageIndex)) {
        const imgBytes = dataUrlToUint8Array(snap.imageDataUrl);
        if (!imgBytes) continue;
        try {
          const embedded = await pdfDoc.embedPng(imgBytes);
          const scaleFactor = Math.min(1, MAX_W / embedded.width, 260 / embedded.height);
          const drawW = embedded.width * scaleFactor;
          const drawH = embedded.height * scaleFactor;
          ensureSpace(drawH + 28);
          drawParagraph(
            `[${formatPageRef(snap.pageIndex, project.pageLabels)}] ${snap.caption || 'Snapshot'}`,
            9,
            rgb(0.1, 0.35, 0.55)
          );
          curPage.drawImage(embedded, {
            x: MARGIN,
            y: y - drawH,
            width: drawW,
            height: drawH,
          });
          y -= drawH + 14;
        } catch {
          drawParagraph(`[S. ${snap.pageIndex + 1}] Snapshot konnte nicht eingebettet werden`, 9);
        }
      }
    }
  }

  return await pdfDoc.save();
}
