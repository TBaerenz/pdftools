import type {
  CompanionArrowLink,
  CompanionBlock,
  CompanionInlineRun,
} from '../types/tools';

export function cssColorToHex(color: string | null | undefined): string | undefined {
  if (!color) return undefined;
  const trimmed = color.trim();
  if (trimmed.startsWith('#') && (trimmed.length === 7 || trimmed.length === 4)) {
    if (trimmed.length === 4) {
      return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
    }
    return trimmed;
  }
  const rgbMatch = trimmed.match(/rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, parseInt(n, 10)))
        .toString(16)
        .padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  return undefined;
}

function collectInlineRuns(
  node: Node,
  inherited: Omit<CompanionInlineRun, 'text'>
): CompanionInlineRun[] {
  if (node.nodeType === 3) {
    const text = node.textContent || '';
    if (!text) return [];
    return [{ text, ...inherited }];
  }
  if (node.nodeType !== 1) return [];

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') {
    return [{ text: '\n', ...inherited }];
  }

  const next: Omit<CompanionInlineRun, 'text'> = { ...inherited };

  if (tag === 'strong' || tag === 'b') next.bold = true;
  if (tag === 'em' || tag === 'i') next.italic = true;
  if (tag === 'u') next.underline = true;

  const anchorAttr = el.getAttribute('data-anchor-id');
  if (anchorAttr) next.anchorId = anchorAttr;

  if (el.style?.color) {
    const hex = cssColorToHex(el.style.color);
    if (hex) next.color = hex;
  }
  if (el.style?.backgroundColor) {
    const hex = cssColorToHex(el.style.backgroundColor);
    if (hex) next.highlightColor = hex;
  }
  if (tag === 'mark' && !next.highlightColor) {
    const dataColor = el.getAttribute('data-color');
    next.highlightColor = cssColorToHex(dataColor) || '#fef08a';
  }

  const runs: CompanionInlineRun[] = [];
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 1) {
      const childTag = (child as HTMLElement).tagName.toLowerCase();
      if (childTag === 'ul' || childTag === 'ol') {
        continue;
      }
    }
    runs.push(...collectInlineRuns(child, next));
  }
  return runs;
}

/**
 * Wandelt TipTap-HTML einer Begleitdokument-Seite in strukturierte Blöcke
 * für den Vektor-PDF-Export um.
 */
export function parseCompanionHtmlToBlocks(html: string): CompanionBlock[] {
  if (!html || !html.trim()) return [];

  if (typeof DOMParser === 'undefined') {
    const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return plain ? [{ type: 'p', runs: [{ text: plain }] }] : [];
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks: CompanionBlock[] = [];

  const processList = (listEl: Element, kind: 'ul-li' | 'ol-li', depth: number) => {
    let itemNum = 0;
    for (const child of Array.from(listEl.children)) {
      if (child.tagName.toLowerCase() !== 'li') continue;
      itemNum += 1;
      const runs = collectInlineRuns(child, {});
      blocks.push({
        type: kind,
        indexInList: kind === 'ol-li' ? itemNum : undefined,
        indentLevel: depth > 0 ? depth : undefined,
        runs,
      });
      for (const nested of Array.from(child.children)) {
        const nTag = nested.tagName.toLowerCase();
        if (nTag === 'ul') {
          processList(nested, 'ul-li', depth + 1);
        } else if (nTag === 'ol') {
          processList(nested, 'ol-li', depth + 1);
        }
      }
    }
  };

  const processNode = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'h1') {
      blocks.push({ type: 'h1', runs: collectInlineRuns(el, { bold: true }) });
    } else if (tag === 'h2') {
      blocks.push({ type: 'h2', runs: collectInlineRuns(el, { bold: true }) });
    } else if (tag === 'ul') {
      processList(el, 'ul-li', 0);
    } else if (tag === 'ol') {
      processList(el, 'ol-li', 0);
    } else if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
      blocks.push({ type: 'p', runs: collectInlineRuns(el, {}) });
    } else {
      const runs = collectInlineRuns(el, {});
      if (runs.length > 0) {
        blocks.push({ type: 'p', runs });
      }
    }
  };

  for (const child of Array.from(doc.body.children)) {
    processNode(child);
  }

  if (blocks.length === 0 && doc.body.textContent?.trim()) {
    blocks.push({
      type: 'p',
      runs: [{ text: doc.body.textContent.trim() }],
    });
  }

  return blocks;
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasCompanionContent(
  pagesHtml: string[],
  arrows: CompanionArrowLink[]
): boolean {
  if (arrows.length > 0) return true;
  return pagesHtml.some((html) => stripHtmlToText(html).length > 0);
}
