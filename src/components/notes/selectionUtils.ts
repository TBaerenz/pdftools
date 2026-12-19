import type { PdfNotesRect } from '../../types/tools';

/**
 * Konvertiert die ClientRects einer Browser-Textauswahl innerhalb einer PDF-Seite
 * in normierte, leicht verschmolzene Prozent-Rechtecke (0..1).
 * Unterstützt saubere mehrzeilige & mehrspaltige Markierungen.
 */
export function normalizeSelectionRects(
  range: Range,
  pageEl: HTMLElement
): PdfNotesRect[] {
  const pageRect = pageEl.getBoundingClientRect();
  if (pageRect.width <= 0 || pageRect.height <= 0) return [];

  const rawRects = Array.from(range.getClientRects()).filter(
    (r) => r.width >= 2 && r.height >= 2
  );

  // Nur Rechtecke behalten, die wirklich innerhalb dieser Seite liegen
  const clipped: PdfNotesRect[] = [];
  for (const r of rawRects) {
    const left = Math.max(pageRect.left, r.left);
    const right = Math.min(pageRect.right, r.right);
    const top = Math.max(pageRect.top, r.top);
    const bottom = Math.min(pageRect.bottom, r.bottom);
    if (right - left < 2 || bottom - top < 2) continue;

    clipped.push({
      xPercent: (left - pageRect.left) / pageRect.width,
      yPercent: (top - pageRect.top) / pageRect.height,
      widthPercent: (right - left) / pageRect.width,
      heightPercent: (bottom - top) / pageRect.height,
    });
  }

  if (clipped.length <= 1) return clipped;

  // Rechtecke auf derselben Zeile (und in derselben Spalte, max. 1.5% Lücke) verschmelzen
  clipped.sort((a, b) => {
    if (Math.abs(a.yPercent - b.yPercent) > 0.008) return a.yPercent - b.yPercent;
    return a.xPercent - b.xPercent;
  });

  const merged: PdfNotesRect[] = [];
  for (const cur of clipped) {
    const prev = merged[merged.length - 1];
    if (!prev) {
      merged.push({ ...cur });
      continue;
    }
    const sameRow = Math.abs(prev.yPercent - cur.yPercent) <= 0.008;
    const prevRight = prev.xPercent + prev.widthPercent;
    const curRight = cur.xPercent + cur.widthPercent;
    const closeHorizontal = cur.xPercent <= prevRight + 0.015;
    const similarHeight =
      Math.max(prev.heightPercent, cur.heightPercent) <=
      Math.min(prev.heightPercent, cur.heightPercent) * 1.8;

    if (sameRow && closeHorizontal && similarHeight) {
      const top = Math.min(prev.yPercent, cur.yPercent);
      const bottom = Math.max(prev.yPercent + prev.heightPercent, cur.yPercent + cur.heightPercent);
      prev.xPercent = Math.min(prev.xPercent, cur.xPercent);
      prev.yPercent = top;
      prev.widthPercent = Math.max(prevRight, curRight) - prev.xPercent;
      prev.heightPercent = bottom - top;
    } else {
      merged.push({ ...cur });
    }
  }

  return merged;
}

/**
 * Extrahiert normalisierte Tags (ohne führendes #, kleingeschrieben, eindeutig)
 * aus einer Benutzereingabe wie "#methodik Theorie, #kritik".
 */
export function parseTagInput(raw: string): string[] {
  const parts = raw
    .split(/[\s,;]+/)
    .map((p) => p.replace(/^#+/, '').trim())
    .filter((p) => p.length > 0 && p.length <= 40);
  return Array.from(new Set(parts));
}

/**
 * Schneidet einen normierten Bereich (0..1) als scharfes PNG aus einem gerenderten PDF-Canvas aus.
 */
export function cropCanvasToDataUrl(canvas: HTMLCanvasElement, rect: PdfNotesRect): string {
  const sx = Math.max(0, Math.floor(rect.xPercent * canvas.width));
  const sy = Math.max(0, Math.floor(rect.yPercent * canvas.height));
  const sw = Math.max(4, Math.min(canvas.width - sx, Math.ceil(rect.widthPercent * canvas.width)));
  const sh = Math.max(4, Math.min(canvas.height - sy, Math.ceil(rect.heightPercent * canvas.height)));

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sw, sh);
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return out.toDataURL('image/png');
}
