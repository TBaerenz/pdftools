/**
 * Konvertiert ggf. reinen Text (aus früheren Phase-1/2-Ständen) verlustfrei in TipTap-kompatibles HTML.
 */
export function ensureHtmlContent(raw: string): string {
  if (!raw || !raw.trim()) return '';
  if (/<(p|h[1-6]|ul|ol|li|blockquote|pre|figure|div|span)\b/i.test(raw)) {
    return raw;
  }
  return raw
    .split(/\n{2,}/)
    .map((block) => {
      const escaped = block
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>');
      if (block.trimStart().startsWith('> ')) {
        return `<blockquote><p>${escaped.replace(/^&gt;\s?/, '')}</p></blockquote>`;
      }
      return `<p>${escaped}</p>`;
    })
    .join('');
}

/**
 * Extrahiert eindeutige #Tags aus einem beliebigen HTML- oder Klartext-String.
 */
export function extractHashtagsFromHtml(html: string): string[] {
  if (!html) return [];
  const plain = html.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/gi, ' ');
  const matches = plain.match(/(?:^|[\s(„>])#([\p{L}\p{N}_-]{2,40})/gu);
  if (!matches) return [];
  const set = new Set<string>();
  for (const m of matches) {
    const clean = m.replace(/^[^#]*#/, '').trim();
    if (clean) set.add(clean);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'de'));
}

/**
 * Liest alle highlightId-Referenzen aus Deep-Link-Pills im HTML aus.
 */
export function extractLinkedHighlightIdsFromHtml(html: string): Set<string> {
  const ids = new Set<string>();
  if (!html) return ids;
  const regex = /data-highlight-id="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    if (match[1]) ids.add(match[1]);
  }
  return ids;
}
