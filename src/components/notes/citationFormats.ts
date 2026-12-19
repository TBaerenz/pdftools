import type { PdfNotesMetadata } from '../../types/tools';

export interface ParsedAuthor {
  last: string;
  first: string;
  initials: string;
}

export interface CitationSuggestion {
  id: string;
  name: string;
  shortNote?: string;
  fullReference: string;
}

function parseSingleAuthor(raw: string): ParsedAuthor | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  let last = '';
  let first = '';

  if (cleaned.includes(',')) {
    const [lastPart, ...rest] = cleaned.split(',');
    last = lastPart.trim();
    first = rest.join(' ').trim();
  } else {
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
      last = parts[0];
      first = '';
    } else {
      last = parts[parts.length - 1];
      first = parts.slice(0, -1).join(' ');
    }
  }

  if (!last) return null;
  const initials = first
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(' ');

  return { last, first, initials };
}

export function parseAuthors(rawAuthors: string): ParsedAuthor[] {
  const trimmed = rawAuthors.trim();
  if (!trimmed) return [];

  // Trenne Autoren bevorzugt an Semikolon oder " und " / " & "
  let chunks: string[];
  if (trimmed.includes(';')) {
    chunks = trimmed.split(';');
  } else if (/\s+(?:und|and|&)\s+/i.test(trimmed)) {
    chunks = trimmed.split(/\s+(?:und|and|&)\s+/i);
  } else {
    // Einzelner Autor ("Müller, Anna" oder "Anna Müller")
    chunks = [trimmed];
  }

  return chunks.map(parseSingleAuthor).filter((a): a is ParsedAuthor => a !== null);
}

function formatDoiUrl(doiOrSource: string): string {
  const v = doiOrSource.trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (/^10\.\d{4,9}\//i.test(v)) return `https://doi.org/${v}`;
  return v;
}

function formatShortAuthorsApa(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return 'o. A.';
  if (authors.length === 1) return authors[0].last;
  if (authors.length === 2) return `${authors[0].last} & ${authors[1].last}`;
  return `${authors[0].last} et al.`;
}

function formatShortAuthorsDe(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return 'o. A.';
  if (authors.length === 1) return authors[0].last;
  if (authors.length === 2) return `${authors[0].last} und ${authors[1].last}`;
  return `${authors[0].last} et al.`;
}

function formatBibtexKey(authors: ParsedAuthor[], year: string, title: string): string {
  const firstAuthor = (authors[0]?.last || 'quelle')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]/g, '');
  const yr = year.replace(/[^0-9]/g, '') || 'oj';
  const word = (title.split(/\s+/).find((w) => w.length > 3) || 'werk')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]/g, '');
  return `${firstAuthor}${yr}${word}`;
}

/**
 * Erzeugt live formatierte Zitiervorschläge entlang der gängigsten wissenschaftlichen Zitierstandards.
 */
export function buildCitationSuggestions(
  metadata: PdfNotesMetadata,
  pageLabel = '14'
): CitationSuggestion[] {
  const authors = parseAuthors(metadata.authors);
  const title = metadata.title.trim() || 'Titel des Werks';
  const year = metadata.year.trim() || 'o. J.';
  const pub = (metadata.publisherOrJournal || '').trim();
  const sourceRaw = metadata.doiOrSource.trim();
  const sourceUrl = formatDoiUrl(sourceRaw);
  const cleanPage = pageLabel.trim() || '14';

  const shortApa = formatShortAuthorsApa(authors);
  const shortDe = formatShortAuthorsDe(authors);

  // APA 7
  const apaAuthors =
    authors.length === 0
      ? 'o. A.'
      : authors
          .map((a) => (a.initials ? `${a.last}, ${a.initials}` : a.last))
          .reduce((acc, cur, idx, arr) => {
            if (idx === 0) return cur;
            if (idx === arr.length - 1) return `${acc}, & ${cur}`;
            return `${acc}, ${cur}`;
          }, '');
  const apaFull = [
    `${apaAuthors} (${year}).`,
    `${title}.`,
    pub ? `${pub}.` : '',
    sourceUrl || '',
  ]
    .filter(Boolean)
    .join(' ');

  // Harvard
  const harvardAuthors =
    authors.length === 0
      ? 'o. A.'
      : authors
          .map((a) => (a.initials ? `${a.last}, ${a.initials}` : a.last))
          .reduce((acc, cur, idx, arr) => {
            if (idx === 0) return cur;
            if (idx === arr.length - 1) return `${acc} & ${cur}`;
            return `${acc}, ${cur}`;
          }, '');
  const harvardFull = [
    `${harvardAuthors} (${year})`,
    `${title}.`,
    pub ? `${pub}.` : '',
    sourceRaw ? `Verfügbar unter: ${sourceUrl}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  // Deutsche Zitierweise (Fußnote / DIN ISO 690)
  const deFullAuthors =
    authors.length === 0
      ? 'o. A.'
      : authors.map((a) => (a.first ? `${a.last}, ${a.first}` : a.last)).join(' / ');
  const deFootnote = `${deFullAuthors}: ${title}.${pub ? ` ${pub},` : ''} ${year}, S. ${cleanPage}.${sourceRaw ? ` ${sourceUrl}` : ''}`;

  // Chicago (Autor-Jahr)
  const chicagoAuthors =
    authors.length === 0
      ? 'o. A.'
      : authors
          .map((a, idx) =>
            idx === 0
              ? a.first
                ? `${a.last}, ${a.first}`
                : a.last
              : a.first
              ? `${a.first} ${a.last}`
              : a.last
          )
          .reduce((acc, cur, idx, arr) => {
            if (idx === 0) return cur;
            if (idx === arr.length - 1) return `${acc}, und ${cur}`;
            return `${acc}, ${cur}`;
          }, '');
  const chicagoFull = [
    `${chicagoAuthors}.`,
    `${year}.`,
    `${title}.`,
    pub ? `${pub}.` : '',
    sourceUrl ? `${sourceUrl}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  // MLA 9
  const mlaAuthors =
    authors.length === 0
      ? 'o. A.'
      : authors.length === 1
      ? authors[0].first
        ? `${authors[0].last}, ${authors[0].first}`
        : authors[0].last
      : authors.length === 2
      ? `${authors[0].last}${authors[0].first ? `, ${authors[0].first}` : ''}, und ${
          authors[1].first ? `${authors[1].first} ${authors[1].last}` : authors[1].last
        }`
      : `${authors[0].last}${authors[0].first ? `, ${authors[0].first}` : ''}, et al.`;
  const mlaFull = [
    `${mlaAuthors}.`,
    `${title}.`,
    pub ? `${pub},` : '',
    `${year}.`,
    sourceUrl ? `${sourceUrl}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/,\s*\./g, '.');

  // IEEE
  const ieeeAuthors =
    authors.length === 0
      ? 'o. A.'
      : authors
          .map((a) => (a.initials ? `${a.initials} ${a.last}` : a.last))
          .reduce((acc, cur, idx, arr) => {
            if (idx === 0) return cur;
            if (idx === arr.length - 1) return `${acc}, and ${cur}`;
            return `${acc}, ${cur}`;
          }, '');
  const ieeeFull = [
    `[1] ${ieeeAuthors}, „${title},“`,
    pub ? `${pub},` : '',
    `${year}.`,
    sourceRaw ? (/^10\./i.test(sourceRaw) ? `doi: ${sourceRaw}.` : sourceRaw) : '',
  ]
    .filter(Boolean)
    .join(' ');

  // BibTeX
  const bibKey = formatBibtexKey(authors, metadata.year, title);
  const bibAuthors =
    authors.length === 0
      ? 'o. A.'
      : authors.map((a) => (a.first ? `${a.last}, ${a.first}` : a.last)).join(' and ');
  const isDoi = /^10\.\d{4,9}\//i.test(sourceRaw) || /doi\.org\//i.test(sourceRaw);
  const cleanDoi = sourceRaw.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  const bibLines = [
    `@book{${bibKey},`,
    `  author    = {${bibAuthors}},`,
    `  title     = {${title}},`,
    metadata.year.trim() ? `  year      = {${metadata.year.trim()}},` : null,
    pub ? `  publisher = {${pub}},` : null,
    sourceRaw
      ? isDoi
        ? `  doi       = {${cleanDoi}},`
        : `  url       = {${sourceUrl}},`
      : null,
    `}`,
  ].filter(Boolean);

  return [
    {
      id: 'apa',
      name: 'APA 7',
      shortNote: `(${shortApa}, ${year}, S. ${cleanPage})`,
      fullReference: apaFull,
    },
    {
      id: 'harvard',
      name: 'Harvard',
      shortNote: `(${shortApa} ${year}, S. ${cleanPage})`,
      fullReference: harvardFull,
    },
    {
      id: 'de',
      name: 'Deutsche Zitierweise (Fußnote)',
      shortNote: `${shortDe} ${year}, S. ${cleanPage}.`,
      fullReference: deFootnote,
    },
    {
      id: 'chicago',
      name: 'Chicago (Autor-Jahr)',
      shortNote: `(${shortDe} ${year}, ${cleanPage})`,
      fullReference: chicagoFull,
    },
    {
      id: 'mla',
      name: 'MLA 9',
      shortNote: `(${shortDe} ${cleanPage})`,
      fullReference: mlaFull,
    },
    {
      id: 'ieee',
      name: 'IEEE',
      shortNote: `[1, S. ${cleanPage}]`,
      fullReference: ieeeFull,
    },
    {
      id: 'bibtex',
      name: 'BibTeX',
      fullReference: bibLines.join('\n'),
    },
  ];
}
