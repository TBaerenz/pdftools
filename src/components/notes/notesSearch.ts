import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PdfNotesHighlight, PdfNotesSnapshot } from '../../types/tools';
import { extractHashtagsFromHtml } from './notesEditorHelpers';
import { formatPageRef } from './pageLabels';

export interface IndexedPdfPage {
  pageIndex: number; // 0-basiert
  text: string;
}

export type NotesSearchSource = 'all' | 'pdf' | 'highlights' | 'notes' | 'tags';

export interface NotesSearchResult {
  id: string;
  source: Exclude<NotesSearchSource, 'all'>;
  title: string;
  snippet: string;
  matchTerm: string;
  pageIndex?: number;
  highlightId?: string;
  tag?: string;
}

function stripHtmlForSearch(html: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|li|blockquote|pre|figure|div)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSnippet(text: string, queryLower: string, radius = 52): string {
  const idx = text.toLowerCase().indexOf(queryLower);
  if (idx === -1) return text.slice(0, radius * 2);
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + queryLower.length + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

/**
 * Extrahiert den Volltext aller PDF-Seiten lokal im Browser (progressiv mit Callback).
 */
export async function buildPdfTextIndex(
  pdfDoc: PDFDocumentProxy,
  onProgress?: (current: number, total: number) => void,
  shouldCancel?: () => boolean
): Promise<IndexedPdfPage[]> {
  const total = pdfDoc.numPages;
  const pages: IndexedPdfPage[] = [];

  for (let i = 1; i <= total; i++) {
    if (shouldCancel?.()) break;
    const page = await pdfDoc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const parts: string[] = [];
    for (const item of content.items) {
      if ('str' in item && item.str) {
        const tx = item.transform;
        const [vx, vy] = vp.convertToViewportPoint(tx[4], tx[5]);
        // Text außerhalb einer CropBox (z. B. nach Doppelseiten-Teilung) ausschließen
        if (vx < -10 || vx > vp.width + 10 || vy < -10 || vy > vp.height + 10) {
          continue;
        }
        parts.push(item.str);
      }
    }
    const text = parts.join(' ').replace(/\s+/g, ' ').trim();
    pages.push({ pageIndex: i - 1, text });
    if (onProgress && (i === 1 || i === total || i % 5 === 0)) {
      onProgress(i, total);
    }
  }

  return pages;
}

/**
 * Kombinierte Suche über PDF-Volltext, Markierungen, Notizen und #Tags.
 */
export function runCombinedNotesSearch(params: {
  query: string;
  sourceFilter: NotesSearchSource;
  pdfPages: IndexedPdfPage[];
  highlights: PdfNotesHighlight[];
  snapshots: PdfNotesSnapshot[];
  documentHtml: string;
  pageNotesHtml: string[];
  pageLabels?: string[];
  maxPdfResults?: number;
}): NotesSearchResult[] {
  const rawQuery = params.query.trim();
  if (!rawQuery) return [];

  const qNormalized = rawQuery.replace(/^#+/, '').toLowerCase();
  if (!qNormalized) return [];

  const isTagQuery = rawQuery.startsWith('#');
  const results: NotesSearchResult[] = [];
  const maxPdf = params.maxPdfResults ?? 60;

  // 1. Tags durchsuchen
  if (params.sourceFilter === 'all' || params.sourceFilter === 'tags') {
    const tagSet = new Set<string>();
    for (const h of params.highlights) for (const t of h.tags) tagSet.add(t);
    for (const s of params.snapshots) for (const t of s.tags) tagSet.add(t);
    for (const t of extractHashtagsFromHtml(params.documentHtml)) tagSet.add(t);
    for (const html of params.pageNotesHtml) {
      for (const t of extractHashtagsFromHtml(html)) tagSet.add(t);
    }

    for (const tag of Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'de'))) {
      if (tag.toLowerCase().includes(qNormalized)) {
        const hlCount = params.highlights.filter((h) => h.tags.includes(tag)).length;
        const snapCount = params.snapshots.filter((s) => s.tags.includes(tag)).length;
        results.push({
          id: `tag_${tag}`,
          source: 'tags',
          title: `#${tag}`,
          snippet: `${hlCount} Markierung(en) · ${snapCount} Snapshot(s) mit diesem Tag`,
          matchTerm: qNormalized,
          tag,
        });
      }
    }
  }

  // 2. Markierungen & Kommentare durchsuchen
  if (params.sourceFilter === 'all' || params.sourceFilter === 'highlights') {
    for (const hl of params.highlights) {
      const hay = `${hl.text} ${hl.comment || ''} ${hl.tags.map((t) => `#${t}`).join(' ')}`;
      if (hay.toLowerCase().includes(qNormalized)) {
        results.push({
          id: `hl_${hl.id}`,
          source: 'highlights',
          title: `Markierung · ${formatPageRef(hl.pageIndex, params.pageLabels)}`,
          snippet: buildSnippet(hay, qNormalized),
          matchTerm: qNormalized,
          pageIndex: hl.pageIndex,
          highlightId: hl.id,
        });
      }
    }
  }

  // 3. Notizen (Gesamtdokument + Seiten-Sync) durchsuchen
  if (params.sourceFilter === 'all' || params.sourceFilter === 'notes') {
    const docPlain = stripHtmlForSearch(params.documentHtml);
    if (docPlain && docPlain.toLowerCase().includes(qNormalized)) {
      results.push({
        id: 'note_doc',
        source: 'notes',
        title: 'Notizen (Gesamtdokument)',
        snippet: buildSnippet(docPlain, qNormalized),
        matchTerm: qNormalized,
      });
    }

    params.pageNotesHtml.forEach((html, pageIdx) => {
      const plain = stripHtmlForSearch(html);
      if (plain && plain.toLowerCase().includes(qNormalized)) {
        results.push({
          id: `note_page_${pageIdx}`,
          source: 'notes',
          title: `Notiz · ${formatPageRef(pageIdx, params.pageLabels)}`,
          snippet: buildSnippet(plain, qNormalized),
          matchTerm: qNormalized,
          pageIndex: pageIdx,
        });
      }
    });
  }

  // 4. PDF-Volltext durchsuchen (nur wenn keine explizite #-Tag-Suche)
  if (!isTagQuery && (params.sourceFilter === 'all' || params.sourceFilter === 'pdf')) {
    let count = 0;
    for (const page of params.pdfPages) {
      if (count >= maxPdf) break;
      const lower = page.text.toLowerCase();
      let searchFrom = 0;
      while (count < maxPdf) {
        const hitIdx = lower.indexOf(qNormalized, searchFrom);
        if (hitIdx === -1) break;
        const start = Math.max(0, hitIdx - 48);
        const end = Math.min(page.text.length, hitIdx + qNormalized.length + 58);
        const prefix = start > 0 ? '…' : '';
        const suffix = end < page.text.length ? '…' : '';
        results.push({
          id: `pdf_${page.pageIndex}_${hitIdx}`,
          source: 'pdf',
          title: `PDF · ${formatPageRef(page.pageIndex, params.pageLabels)}`,
          snippet: `${prefix}${page.text.slice(start, end).trim()}${suffix}`,
          matchTerm: qNormalized,
          pageIndex: page.pageIndex,
        });
        count++;
        searchFrom = hitIdx + Math.max(1, qNormalized.length);
      }
    }
  }

  return results;
}
