import type { PDFDocumentProxy } from 'pdfjs-dist';

export type PageLabelSource = 'pdf-labels' | 'detected' | 'manual' | 'index';

export interface PageLabelsDetectionResult {
  labels: string[];
  source: PageLabelSource;
  detectedOffset: number;
}

const ROMAN_PAIRS: [number, string][] = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i'],
];

export function toLowerRoman(num: number): string {
  if (!Number.isFinite(num) || num <= 0 || num > 3999) return String(num);
  let remaining = Math.floor(num);
  let out = '';
  for (const [val, sym] of ROMAN_PAIRS) {
    while (remaining >= val) {
      out += sym;
      remaining -= val;
    }
  }
  return out;
}

/**
 * Erzeugt Buch-Seitenzahlen anhand der Angabe, welche gedruckte Buchseite
 * einer bestimmten PDF-Seite entspricht (z. B. PDF-Seite 15 = Buchseite 1 -> Titelei i..xiv).
 */
export function buildOffsetPageLabels(
  numPages: number,
  anchorPageIndex: number,
  anchorPrintedNumber: number
): { labels: string[]; offset: number } {
  const offset = Math.round(anchorPrintedNumber) - (anchorPageIndex + 1);
  const labels: string[] = [];

  for (let i = 0; i < numPages; i++) {
    const printed = i + 1 + offset;
    if (printed >= 1) {
      labels.push(String(printed));
    } else {
      // Vorspann / Titelei vor Buchseite 1 in römischen Kleinbuchstaben
      labels.push(toLowerRoman(i + 1));
    }
  }

  return { labels, offset };
}

/**
 * Prüft, ob ein Textstück aus Kopf-/Fußzeile wie eine alleinstehende gedruckte Seitenzahl aussieht.
 */
export function parsePrintedPageCandidate(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/^[-–—·•|[\]()\s]+/, '')
    .replace(/[-–—·•|[\]()\s]+$/, '')
    .replace(/^(?:s\.|seite|p\.|pp\.)\s*/i, '')
    .trim();

  if (!/^\d{1,4}$/.test(cleaned)) return null;
  const num = parseInt(cleaned, 10);
  if (!Number.isFinite(num) || num <= 0 || num > 3500) return null;
  return num;
}

/**
 * Liest zuerst offizielle PDF-/PageLabels aus. Falls keine (oder nur triviale 1..N)
 * vorhanden sind, werden gedruckte Seitenzahlen aus Kopf- und Fußzeilen lokal erkannt.
 */
export async function extractPrintedPageLabels(
  pdfDoc: PDFDocumentProxy
): Promise<PageLabelsDetectionResult> {
  const numPages = pdfDoc.numPages;
  const fallback = Array.from({ length: numPages }, (_, i) => String(i + 1));

  // 1. Offizielle PDF-/PageLabels (z. B. i, ii, iii, 1, 2, 3 oder 241, 242, ...)
  try {
    const rawLabels = await pdfDoc.getPageLabels();
    if (Array.isArray(rawLabels) && rawLabels.length === numPages) {
      const cleaned = rawLabels.map((l, i) => (l && l.trim() ? l.trim() : String(i + 1)));
      const differsFromIndex = cleaned.some((l, i) => l !== String(i + 1));
      if (differsFromIndex) {
        return {
          labels: cleaned,
          source: 'pdf-labels',
          detectedOffset: 0,
        };
      }
    }
  } catch {
    // Keine PageLabels vorhanden
  }

  // 2. Heuristische Erkennung in Kopf-/Fußzeile (obere 14 % oder untere 14 % der Seite)
  const samplePages: number[] = [];
  const step = numPages <= 18 ? 1 : Math.max(1, Math.floor((numPages - 2) / 14));
  for (let i = 0; i < numPages && samplePages.length < 18; i += step) {
    samplePages.push(i);
  }
  // Häufig beginnen Buchseite 1 erst nach Cover/Inhaltsverzeichnis
  for (const extra of [1, 2, 3, 4, 5]) {
    if (extra < numPages && !samplePages.includes(extra)) {
      samplePages.push(extra);
    }
  }

  const deltaCounts = new Map<number, number>();

  for (const pageIdx of samplePages) {
    try {
      const page = await pdfDoc.getPage(pageIdx + 1);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const topLimit = vp.height * 0.14;
      const bottomLimit = vp.height * 0.86;
      const seenOnPage = new Set<number>();

      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const tx = item.transform;
        const [vx, vy] = vp.convertToViewportPoint(tx[4], tx[5]);
        // Nur sichtbare Einträge innerhalb der CropBox betrachten
        if (vx < -4 || vx > vp.width + 4 || vy < -4 || vy > vp.height + 4) continue;
        if (vy > topLimit && vy < bottomLimit) continue;

        const candidate = parsePrintedPageCandidate(item.str);
        if (candidate === null) continue;
        // Jahreszahlen in Fußzeilen (1900..2099) ignorieren, außer sie passen zu Offset 0
        if (candidate >= 1900 && candidate <= 2099 && Math.abs(candidate - (pageIdx + 1)) > 500) {
          continue;
        }
        const delta = candidate - (pageIdx + 1);
        if (seenOnPage.has(delta)) continue;
        seenOnPage.add(delta);
        deltaCounts.set(delta, (deltaCounts.get(delta) || 0) + 1);
      }
    } catch {
      // Einzelne Seite überspringen
    }
  }

  let bestDelta = 0;
  let bestCount = 0;
  for (const [delta, count] of deltaCounts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestDelta = delta;
    }
  }

  if (bestDelta !== 0 && bestCount >= 2) {
    const labels: string[] = [];
    for (let i = 0; i < numPages; i++) {
      const printed = i + 1 + bestDelta;
      labels.push(printed >= 1 ? String(printed) : toLowerRoman(i + 1));
    }
    return {
      labels,
      source: 'detected',
      detectedOffset: bestDelta,
    };
  }

  return {
    labels: fallback,
    source: 'index',
    detectedOffset: 0,
  };
}

/**
 * Liefert die angezeigte Buch-Seitenzahl (z. B. "14" oder "iv") für einen 0-basierten PDF-Index.
 */
export function formatPageLabel(pageIndex: number, pageLabels?: string[]): string {
  if (!Number.isFinite(pageIndex) || pageIndex < 0) return '1';
  const custom = pageLabels?.[pageIndex]?.trim();
  return custom || String(pageIndex + 1);
}

/**
 * Formatiert einen kompakten Seitenverweis wie "S. 14" bzw. "S. iv".
 */
export function formatPageRef(pageIndex: number, pageLabels?: string[]): string {
  return `S. ${formatPageLabel(pageIndex, pageLabels)}`;
}

/**
 * Löst eine Benutzereingabe (z. B. "14" oder "iv") zuerst über die Buch-Seitenzahlen
 * und sonst als 1-basierte PDF-Seitenzahl auf.
 */
export function findPageIndexByLabel(
  input: string,
  pageLabels: string[] | undefined,
  numPages: number
): number | null {
  const cleaned = input.trim().toLowerCase();
  if (!cleaned || numPages <= 0) return null;

  if (Array.isArray(pageLabels) && pageLabels.length > 0) {
    const exactIdx = pageLabels.findIndex((l) => l.trim().toLowerCase() === cleaned);
    if (exactIdx !== -1) return exactIdx;
  }

  const parsed = parseInt(cleaned, 10);
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= numPages) {
    return parsed - 1;
  }
  return null;
}

export interface TypedPageRefMatch {
  matchedText: string;
  startOffset: number;
  pageIndex: number;
  label: string;
}

/**
 * Erkennt getippte Seitenverweise am Ende einer Zeichenkette (z. B. "S.143", "S. 143", "s.12", "S. iv")
 * und löst sie auf den passenden 0-basierten PDF-Seitenindex auf.
 * Römische Ziffern werden nur umgewandelt, wenn sie tatsächlich in pageLabels vorkommen.
 */
export function parseTypedPageReference(
  textBeforeCursor: string,
  pageLabels: string[] | undefined,
  numPages: number
): TypedPageRefMatch | null {
  if (!textBeforeCursor || numPages <= 0) return null;
  const match = textBeforeCursor.match(/(?:^|[\s(„>])([Ss]\.\s?([ivxlcdmIVXLCDM]{1,7}|\d{1,4}))$/);
  if (!match) return null;

  const matchedText = match[1];
  const rawToken = match[2];
  const startOffset = textBeforeCursor.length - matchedText.length;
  const isDigits = /^\d+$/.test(rawToken);

  if (!isDigits) {
    // Römische Seitenzahlen nur konvertieren, wenn exakt als Buch-Seitenlabel vorhanden
    if (!Array.isArray(pageLabels) || pageLabels.length === 0) return null;
    const exactIdx = pageLabels.findIndex(
      (l) => l.trim().toLowerCase() === rawToken.toLowerCase()
    );
    if (exactIdx === -1) return null;
    return {
      matchedText,
      startOffset,
      pageIndex: exactIdx,
      label: formatPageRef(exactIdx, pageLabels),
    };
  }

  const targetIdx = findPageIndexByLabel(rawToken, pageLabels, numPages);
  if (targetIdx === null) return null;

  return {
    matchedText,
    startOffset,
    pageIndex: targetIdx,
    label: formatPageRef(targetIdx, pageLabels),
  };
}

