import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PdfNotesOutlineItem } from '../../types/tools';

interface RawOutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items?: RawOutlineNode[];
}

async function resolveDestToPageIndex(
  pdfDoc: PDFDocumentProxy,
  dest: string | unknown[] | null
): Promise<number> {
  if (!dest) return -1;
  try {
    let explicitDest: unknown[] | null = null;
    if (typeof dest === 'string') {
      explicitDest = (await pdfDoc.getDestination(dest)) as unknown[] | null;
    } else if (Array.isArray(dest)) {
      explicitDest = dest;
    }
    if (!explicitDest || explicitDest.length === 0) return -1;

    const target = explicitDest[0];
    if (typeof target === 'number') {
      return Math.max(0, Math.min(pdfDoc.numPages - 1, target));
    }
    if (target && typeof target === 'object') {
      const idx = await pdfDoc.getPageIndex(target as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      return Math.max(0, Math.min(pdfDoc.numPages - 1, idx));
    }
    return -1;
  } catch {
    return -1;
  }
}

export async function extractPdfOutline(pdfDoc: PDFDocumentProxy): Promise<PdfNotesOutlineItem[]> {
  try {
    const rawOutline = (await pdfDoc.getOutline()) as RawOutlineNode[] | null;
    if (!rawOutline || rawOutline.length === 0) return [];

    let counter = 0;
    const convertNodes = async (
      nodes: RawOutlineNode[],
      level: number
    ): Promise<PdfNotesOutlineItem[]> => {
      const result: PdfNotesOutlineItem[] = [];
      for (const node of nodes) {
        const pageIndex = await resolveDestToPageIndex(pdfDoc, node.dest);
        const children =
          Array.isArray(node.items) && node.items.length > 0
            ? await convertNodes(node.items, level + 1)
            : [];
        result.push({
          id: `ol_${counter++}`,
          title: (node.title || 'Unbenanntes Kapitel').trim(),
          pageIndex,
          level,
          children,
        });
      }
      return result;
    };

    return await convertNodes(rawOutline, 0);
  } catch {
    return [];
  }
}

export async function extractPdfInitialMetadata(pdfDoc: PDFDocumentProxy) {
  try {
    const meta = await pdfDoc.getMetadata();
    const info = (meta?.info || {}) as Record<string, unknown>;
    const rawDate = typeof info.CreationDate === 'string' ? info.CreationDate : '';
    const yearMatch = rawDate.match(/(?:D:)?(\d{4})/);
    return {
      title: typeof info.Title === 'string' ? info.Title.trim() : '',
      authors: typeof info.Author === 'string' ? info.Author.trim() : '',
      year: yearMatch ? yearMatch[1] : '',
      doiOrSource: typeof info.Subject === 'string' ? info.Subject.trim() : '',
      publisherOrJournal: typeof info.Creator === 'string' ? info.Creator.trim() : '',
    };
  } catch {
    return {
      title: '',
      authors: '',
      year: '',
      doiOrSource: '',
      publisherOrJournal: '',
    };
  }
}
