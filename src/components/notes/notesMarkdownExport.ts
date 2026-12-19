import type {
  PdfNotesHighlight,
  PdfNotesMetadata,
  PdfNotesProjectData,
  PdfNotesSemanticColorId,
} from '../../types/tools';
import { getSemanticColorPreset } from './constants';
import { extractHashtagsFromHtml } from './notesEditorHelpers';
import { formatPageLabel, formatPageRef } from './pageLabels';

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function inlineHtmlToMarkdown(html: string): string {
  return decodeEntities(
    html
      .replace(/<span[^>]*data-deep-link[^>]*>(.*?)<\/span>/gis, '$1')
      .replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**')
      .replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**')
      .replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*')
      .replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, '*$1*')
      .replace(/<u[^>]*>([\s\S]*?)<\/u>/gi, '__$1__')
      .replace(/<mark[^>]*>([\s\S]*?)<\/mark>/gi, '==$1==')
      .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
      .replace(/<br\s*\/?>/gi, '  \n')
      .replace(/<[^>]+>/g, '')
  ).trim();
}

/**
 * Konvertiert das von TipTap erzeugte HTML sauber in Markdown (.md)
 * (für Obsidian, Notion, Zotero, Logseq).
 */
export function htmlNotesToMarkdown(
  html: string,
  options?: { includeInlineImages?: boolean }
): string {
  if (!html || !html.trim()) return '';
  const includeImages = options?.includeInlineImages ?? false;

  // Wenn reiner Text ohne HTML-Tags übergeben wurde
  if (!/<(p|h[1-6]|ul|ol|blockquote|pre|figure)\b/i.test(html)) {
    return html.trim();
  }

  let md = html;

  // Formel-Blöcke
  md = md.replace(
    /<pre[^>]*data-formula-block[^>]*>\s*(?:<code[^>]*>)?([\s\S]*?)(?:<\/code>)?\s*<\/pre>/gi,
    (_m, body) => `\n$$\n${decodeEntities(String(body).replace(/<[^>]+>/g, '')).trim()}\n$$\n\n`
  );

  // Code-Blöcke
  md = md.replace(
    /<pre[^>]*>\s*(?:<code[^>]*>)?([\s\S]*?)(?:<\/code>)?\s*<\/pre>/gi,
    (_m, body) => `\n\`\`\`\n${decodeEntities(String(body).replace(/<[^>]+>/g, '')).trim()}\n\`\`\`\n\n`
  );

  // Snapshot-Figures
  md = md.replace(
    /<figure[^>]*data-notes-snapshot[^>]*>([\s\S]*?)<\/figure>/gi,
    (full, inner) => {
      const pageAttr = full.match(/data-page-index="(\d+)"/);
      const pageNum = pageAttr ? Number(pageAttr[1]) + 1 : 1;
      const capMatch = String(inner).match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i);
      const caption = capMatch
        ? decodeEntities(capMatch[1].replace(/<[^>]+>/g, '')).trim()
        : `Snapshot (S. ${pageNum})`;
      const srcMatch = String(inner).match(/<img[^>]*src="([^"]+)"/i);
      if (includeImages && srcMatch?.[1]) {
        return `\n![${caption}](${srcMatch[1]})\n*${caption} [S. ${pageNum}]*\n\n`;
      }
      return `\n> **[Snapshot · S. ${pageNum}]** ${caption}\n\n`;
    }
  );

  // Überschriften
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_m, inner) => `\n# ${inlineHtmlToMarkdown(inner)}\n\n`);
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_m, inner) => `\n## ${inlineHtmlToMarkdown(inner)}\n\n`);
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_m, inner) => `\n### ${inlineHtmlToMarkdown(inner)}\n\n`);

  // Blockquotes
  md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
    const innerText = String(inner)
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
      .replace(/<\/?p[^>]*>/gi, '');
    const lines = inlineHtmlToMarkdown(innerText)
      .split('\n')
      .map((l) => `> ${l.trim()}`)
      .join('\n');
    return `\n${lines}\n\n`;
  });

  // Geordnete Listen
  md = md.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_m, inner) => {
    let idx = 1;
    const out = String(inner).replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_li, liInner) => {
      const text = inlineHtmlToMarkdown(String(liInner).replace(/<\/?p[^>]*>/gi, ''));
      return `${idx++}. ${text}\n`;
    });
    return `\n${out}\n`;
  });

  // Ungeordnete Listen
  md = md.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_m, inner) => {
    const out = String(inner).replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_li, liInner) => {
      const text = inlineHtmlToMarkdown(String(liInner).replace(/<\/?p[^>]*>/gi, ''));
      return `- ${text}\n`;
    });
    return `\n${out}\n`;
  });

  // Absätze
  md = md.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_m, inner) => {
    const text = inlineHtmlToMarkdown(inner);
    return text ? `${text}\n\n` : '\n';
  });

  // Restliche Tags entfernen & Leerzeilen bereinigen
  md = decodeEntities(md.replace(/<[^>]+>/g, ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return md;
}

function escapeYaml(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function formatCitationShort(
  pageIndex: number,
  meta: PdfNotesMetadata,
  pageLabels?: string[]
): string {
  const shortAuthor = meta.authors.split(',')[0]?.split(';')[0]?.trim();
  const ref = formatPageRef(pageIndex, pageLabels);
  return shortAuthor
    ? `(${shortAuthor}${meta.year ? ` ${meta.year}` : ''}, ${ref})`
    : `(${ref})`;
}

export function buildMarkdownExport(
  project: Pick<
    PdfNotesProjectData,
    | 'pdfFileName'
    | 'metadata'
    | 'documentHtml'
    | 'pageNotesHtml'
    | 'highlights'
    | 'snapshots'
    | 'customColorLabels'
    | 'pageLabels'
  >,
  options?: { includeInlineImages?: boolean }
): string {
  const { metadata, pdfFileName, documentHtml, pageNotesHtml, highlights, snapshots, customColorLabels, pageLabels } =
    project;
  const includeImages = options?.includeInlineImages ?? false;

  const allTags = new Set<string>();
  highlights.forEach((h) => h.tags.forEach((t) => allTags.add(t)));
  snapshots.forEach((s) => s.tags.forEach((t) => allTags.add(t)));
  extractHashtagsFromHtml(documentHtml).forEach((t) => allTags.add(t));
  pageNotesHtml.forEach((html) => extractHashtagsFromHtml(html).forEach((t) => allTags.add(t)));

  const sortedTags = Array.from(allTags).sort((a, b) => a.localeCompare(b, 'de'));
  const title = metadata.title.trim() || pdfFileName.replace(/\.pdf$/i, '');

  const lines: string[] = [];

  // YAML Frontmatter (kompatibel mit Obsidian, Zotero, Logseq, Notion)
  lines.push('---');
  lines.push(`title: ${escapeYaml(title)}`);
  if (metadata.authors) lines.push(`authors: ${escapeYaml(metadata.authors)}`);
  if (metadata.year) lines.push(`year: ${escapeYaml(metadata.year)}`);
  if (metadata.doiOrSource) lines.push(`source: ${escapeYaml(metadata.doiOrSource)}`);
  if (metadata.publisherOrJournal)
    lines.push(`publisher: ${escapeYaml(metadata.publisherOrJournal)}`);
  lines.push(`file: ${escapeYaml(pdfFileName)}`);
  lines.push(`exported: ${escapeYaml(new Date().toISOString().slice(0, 10))}`);
  if (sortedTags.length > 0) {
    lines.push(`tags: [${sortedTags.map((t) => escapeYaml(t)).join(', ')}]`);
  }
  lines.push('---');
  lines.push('');

  lines.push(`# ${title}`);
  lines.push('');

  const metaParts: string[] = [];
  if (metadata.authors) metaParts.push(`**Autor(en):** ${metadata.authors}`);
  if (metadata.year) metaParts.push(`**Jahr:** ${metadata.year}`);
  if (metadata.publisherOrJournal)
    metaParts.push(`**Verlag/Journal:** ${metadata.publisherOrJournal}`);
  if (metadata.doiOrSource) metaParts.push(`**Quelle/DOI:** ${metadata.doiOrSource}`);
  metaParts.push(`**Datei:** \`${pdfFileName}\``);
  lines.push(metaParts.join('  \n'));
  lines.push('');

  // Gesamtdokument-Notizen
  const docMd = htmlNotesToMarkdown(documentHtml, { includeInlineImages: includeImages });
  if (docMd) {
    lines.push('## Notizen & Exzerpt');
    lines.push('');
    lines.push(docMd);
    lines.push('');
  }

  // Seiten-Sync-Notizen
  const nonEmptyPageNotes = pageNotesHtml
    .map((html, idx) => ({ idx, md: htmlNotesToMarkdown(html, { includeInlineImages: includeImages }) }))
    .filter((entry) => entry.md.length > 0);
  if (nonEmptyPageNotes.length > 0) {
    lines.push('## Seitenbezogene Notizen');
    lines.push('');
    for (const entry of nonEmptyPageNotes) {
      lines.push(`### Seite ${formatPageLabel(entry.idx, pageLabels)}`);
      lines.push('');
      lines.push(entry.md);
      lines.push('');
    }
  }

  // Markierungen & Zitate (gruppiert nach Seite)
  if (highlights.length > 0) {
    lines.push('## Markierungen & Zitate');
    lines.push('');
    const sortedHighlights = [...highlights].sort(
      (a, b) => a.pageIndex - b.pageIndex || a.createdAt - b.createdAt
    );
    const byPage = new Map<number, PdfNotesHighlight[]>();
    for (const hl of sortedHighlights) {
      const list = byPage.get(hl.pageIndex);
      if (list) list.push(hl);
      else byPage.set(hl.pageIndex, [hl]);
    }

    for (const [pageIdx, list] of byPage.entries()) {
      lines.push(`### Seite ${formatPageLabel(pageIdx, pageLabels)}`);
      lines.push('');
      for (const hl of list) {
        const label =
          customColorLabels?.[hl.colorId as PdfNotesSemanticColorId] ||
          getSemanticColorPreset(hl.colorId).defaultLabel;
        lines.push(`> „${hl.text}“`);
        lines.push(`> — *${label}* ${formatCitationShort(pageIdx, metadata, pageLabels)}`);
        if (hl.comment) {
          lines.push('');
          lines.push(`**Kommentar:** ${hl.comment}`);
        }
        if (hl.tags.length > 0) {
          lines.push('');
          lines.push(hl.tags.map((t) => `#${t}`).join(' '));
        }
        lines.push('');
      }
    }
  }

  // Snapshots
  if (snapshots.length > 0) {
    lines.push('## Snapshots (Abbildungen / Formeln)');
    lines.push('');
    for (const snap of [...snapshots].sort((a, b) => a.pageIndex - b.pageIndex)) {
      const ref = formatPageRef(snap.pageIndex, pageLabels);
      const cap = snap.caption || `Snapshot (${ref})`;
      if (includeImages && snap.imageDataUrl) {
        lines.push(`### ${cap} [${ref}]`);
        lines.push(`![${cap}](${snap.imageDataUrl})`);
      } else {
        lines.push(`- **[${ref}]** ${cap}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
