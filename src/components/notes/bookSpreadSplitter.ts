import { PDFDocument } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface SpreadDetectionResult {
  hasSpreads: boolean;
  spreadFlags: boolean[];
  spreadCount: number;
  totalPages: number;
  estimatedOutputPages: number;
}

/**
 * Erkennt zuverlässig, ob eine PDF-Datei aus Doppelseiten (2 Buchseiten nebeneinander
 * auf einer Querformat-PDF-Seite) besteht.
 * Einzelne Hochformat-Cover/Rückseiten bleiben unangetastet.
 */
export async function detectBookSpreads(
  pdfDoc: PDFDocumentProxy
): Promise<SpreadDetectionResult> {
  const totalPages = pdfDoc.numPages;
  const spreadFlags: boolean[] = new Array(totalPages).fill(false);

  if (totalPages === 0) {
    return {
      hasSpreads: false,
      spreadFlags,
      spreadCount: 0,
      totalPages: 0,
      estimatedOutputPages: 0,
    };
  }

  // Schritt 1: Seitenverhältnis (angezeigte Orientierung inkl. /Rotate) prüfen
  const ratios: number[] = [];
  const candidateIndices: number[] = [];

  for (let i = 0; i < totalPages; i++) {
    try {
      const page = await pdfDoc.getPage(i + 1);
      const vp = page.getViewport({ scale: 1 });
      const ratio = vp.height > 0 ? vp.width / vp.height : 1;
      ratios.push(ratio);
      if (ratio >= 1.18) {
        candidateIndices.push(i);
      }
    } catch {
      ratios.push(1);
    }
  }

  if (candidateIndices.length === 0) {
    return {
      hasSpreads: false,
      spreadFlags,
      spreadCount: 0,
      totalPages,
      estimatedOutputPages: totalPages,
    };
  }

  // Schritt 2: Stichprobe im Textlayer prüfen, um echte Querformat-Folien/Tabellen
  // (viel Text quer über die exakte Blattmitte) von Buch-Doppelseiten zu unterscheiden.
  const sampleIndices = pickEvenSample(candidateIndices, 6);
  let pagesWithText = 0;
  let pagesWithClearGutter = 0;
  let pagesLookingLikeWideSlide = 0;

  for (const idx of sampleIndices) {
    const ratio = ratios[idx];
    if (ratio > 1.72) {
      // Typisches 16:9-Folienformat (1.78) – nur teilen, wenn wirklich zweispaltig ohne Quertext
      pagesLookingLikeWideSlide++;
    }

    try {
      const page = await pdfDoc.getPage(idx + 1);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const midX = vp.width * 0.5;
      const gutterHalf = vp.width * 0.02;

      let totalItems = 0;
      let crossingItems = 0;

      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        totalItems++;
        const tx = item.transform;
        // Start- & End-X im Viewport-Koordinatensystem grob berechnen
        const rawPtX = tx[4];
        const rawPtY = tx[5];
        const [vx, ] = vp.convertToViewportPoint(rawPtX, rawPtY);
        const itemWidth = Math.max(0, (item.width || 0) * vp.scale);
        const startX = Math.min(vx, vx + itemWidth);
        const endX = Math.max(vx, vx + itemWidth);

        if (startX < midX - gutterHalf && endX > midX + gutterHalf) {
          crossingItems++;
        }
      }

      if (totalItems >= 8) {
        pagesWithText++;
        if (crossingItems / totalItems <= 0.06) {
          pagesWithClearGutter++;
        }
      }
    } catch {
      // Scan ohne Textlayer oder Lesefehler -> ignorieren
    }
  }

  let looksLikeBookSpreads = false;
  const candidateShare = candidateIndices.length / totalPages;

  if (pagesWithText >= 1) {
    // Textbasierte PDFs: deutlicher Buchsteg in der Mitte (kaum Text kreuzt die Mitte)
    const gutterRatio = pagesWithClearGutter / pagesWithText;
    looksLikeBookSpreads =
      gutterRatio >= 0.65 && (candidateShare >= 0.5 || candidateIndices.length >= 2);
    // Wenn die Seiten überwiegend 16:9-Folien sind und die Mehrheit Text in der Mitte hat -> nicht teilen
    if (pagesLookingLikeWideSlide === sampleIndices.length && gutterRatio < 0.9) {
      looksLikeBookSpreads = false;
    }
  } else {
    // Reine Bild-Scans ohne Textlayer: typische Buch-Doppelseiten liegen meist zwischen 1.22 und 1.72
    const bookRatioCandidates = candidateIndices.filter((idx) => ratios[idx] <= 1.72);
    looksLikeBookSpreads =
      bookRatioCandidates.length > 0 &&
      bookRatioCandidates.length / totalPages >= 0.5;
  }

  if (!looksLikeBookSpreads) {
    return {
      hasSpreads: false,
      spreadFlags,
      spreadCount: 0,
      totalPages,
      estimatedOutputPages: totalPages,
    };
  }

  let spreadCount = 0;
  for (const idx of candidateIndices) {
    spreadFlags[idx] = true;
    spreadCount++;
  }

  return {
    hasSpreads: spreadCount > 0,
    spreadFlags,
    spreadCount,
    totalPages,
    estimatedOutputPages: totalPages + spreadCount,
  };
}

function pickEvenSample(indices: number[], maxCount: number): number[] {
  if (indices.length <= maxCount) return indices;
  const step = (indices.length - 1) / (maxCount - 1);
  const out: number[] = [];
  for (let i = 0; i < maxCount; i++) {
    out.push(indices[Math.round(i * step)]);
  }
  return Array.from(new Set(out));
}

/**
 * Teilt markierte Doppelseiten verlustfrei über CropBox & MediaBox in zwei Einzelseiten.
 * Berücksichtigt /Rotate (0°, 90°, 180°, 270°), sodass linke Buchseite immer zuerst kommt.
 */
export async function splitBookSpreadsPdfBytes(
  pdfBytes: Uint8Array,
  spreadFlags: boolean[]
): Promise<Uint8Array> {
  const sourceDoc = await PDFDocument.load(pdfBytes.slice(0), { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  const pageCount = sourceDoc.getPageCount();

  for (let i = 0; i < pageCount; i++) {
    if (!spreadFlags[i]) {
      const [single] = await outDoc.copyPages(sourceDoc, [i]);
      outDoc.addPage(single);
      continue;
    }

    const [leftPage, rightPage] = await outDoc.copyPages(sourceDoc, [i, i]);
    const box = leftPage.getCropBox() || leftPage.getMediaBox();
    const { x, y, width, height } = box;
    const rawAngle = ((leftPage.getRotation().angle % 360) + 360) % 360;

    let leftRect: [number, number, number, number];
    let rightRect: [number, number, number, number];

    if (rawAngle === 90) {
      const halfH = height / 2;
      // Bei 90°-Drehung (im Uhrzeigersinn) liegt der kleinere Y-Bereich visuell links
      leftRect = [x, y, width, halfH];
      rightRect = [x, y + halfH, width, height - halfH];
    } else if (rawAngle === 180) {
      const halfW = width / 2;
      leftRect = [x + halfW, y, width - halfW, height];
      rightRect = [x, y, halfW, height];
    } else if (rawAngle === 270) {
      const halfH = height / 2;
      leftRect = [x, y + halfH, width, height - halfH];
      rightRect = [x, y, width, halfH];
    } else {
      const halfW = width / 2;
      leftRect = [x, y, halfW, height];
      rightRect = [x + halfW, y, width - halfW, height];
    }

    leftPage.setMediaBox(...leftRect);
    leftPage.setCropBox(...leftRect);
    rightPage.setMediaBox(...rightRect);
    rightPage.setCropBox(...rightRect);

    outDoc.addPage(leftPage);
    outDoc.addPage(rightPage);
  }

  return await outDoc.save();
}
