import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import type { PdfNotesHighlight, PdfNotesMetadata, PdfNotesSnapshot } from '../../types/tools';
import { runCombinedNotesSearch } from './notesSearch';
import { buildMarkdownExport, htmlNotesToMarkdown } from './notesMarkdownExport';
import { exportNotesPdfBytes } from './notesPdfExport';

const sampleMetadata: PdfNotesMetadata = {
  title: 'Erkenntnistheorie der Moderne',
  authors: 'Müller, Anna; Schmidt, Peter',
  year: '2024',
  doiOrSource: '10.1000/beispiel',
  publisherOrJournal: 'Wissenschaftsverlag Berlin',
};

const sampleHighlights: PdfNotesHighlight[] = [
  {
    id: 'hl_1',
    pageIndex: 0,
    colorId: 'yellow',
    text: 'Empirische Evidenz erfordert replizierbare Methodik.',
    rects: [{ xPercent: 0.1, yPercent: 0.2, widthPercent: 0.6, heightPercent: 0.04 }],
    comment: 'Wichtige Kernthese → prüfen ≤ 5 %',
    tags: ['Methodik', 'Evidenz'],
    linkedNoteIds: [],
    createdAt: 1000,
  },
  {
    id: 'hl_2',
    pageIndex: 1,
    colorId: 'blue',
    text: 'Begriff der Validität in qualitativen Studien.',
    rects: [{ xPercent: 0.12, yPercent: 0.35, widthPercent: 0.5, heightPercent: 0.03 }],
    comment: '',
    tags: ['Definition'],
    linkedNoteIds: [],
    createdAt: 2000,
  },
];

const sampleSnapshots: PdfNotesSnapshot[] = [
  {
    id: 'snap_1',
    pageIndex: 0,
    rect: { xPercent: 0.1, yPercent: 0.5, widthPercent: 0.4, heightPercent: 0.2 },
    imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    caption: 'Abb. 1: Modellübersicht',
    tags: ['Grafik'],
    createdAt: 1500,
  },
];

describe('PDF Notes Phase 4 – Suche', () => {
  it('durchsucht PDF-Text, Markierungen, Notizen und #Tags kombiniert', () => {
    const results = runCombinedNotesSearch({
      query: 'Methodik',
      sourceFilter: 'all',
      pdfPages: [
        { pageIndex: 0, text: 'In diesem Kapitel wird die Methodik ausführlich erläutert.' },
        { pageIndex: 1, text: 'Zusammenfassung ohne Treffer.' },
      ],
      highlights: sampleHighlights,
      snapshots: sampleSnapshots,
      documentHtml: '<h2>Einleitung</h2><p>Fokus auf quantitative Methodik und #Methodik.</p>',
      pageNotesHtml: ['<p>Seitennotiz zur Methodik auf S. 1.</p>', ''],
    });

    const sources = new Set(results.map((r) => r.source));
    expect(sources.has('tags')).toBe(true);
    expect(sources.has('highlights')).toBe(true);
    expect(sources.has('notes')).toBe(true);
    expect(sources.has('pdf')).toBe(true);
  });

  it('filtert bei #-Suche gezielt ohne PDF-Volltext-Rauschen', () => {
    const results = runCombinedNotesSearch({
      query: '#Evidenz',
      sourceFilter: 'all',
      pdfPages: [{ pageIndex: 0, text: 'Evidenz erscheint mehrfach im PDF.' }],
      highlights: sampleHighlights,
      snapshots: sampleSnapshots,
      documentHtml: '<p>Kurze Notiz ohne Treffer.</p>',
      pageNotesHtml: [''],
    });

    expect(results.some((r) => r.source === 'pdf')).toBe(false);
    expect(results.some((r) => r.source === 'tags' && r.tag === 'Evidenz')).toBe(true);
    expect(results.some((r) => r.source === 'highlights' && r.highlightId === 'hl_1')).toBe(true);
  });

  it('respektiert sourceFilter für einzelne Quellen', () => {
    const onlyPdf = runCombinedNotesSearch({
      query: 'Methodik',
      sourceFilter: 'pdf',
      pdfPages: [{ pageIndex: 0, text: 'Methodik im Fließtext.' }],
      highlights: sampleHighlights,
      snapshots: sampleSnapshots,
      documentHtml: '<p>Methodik in Notizen</p>',
      pageNotesHtml: [''],
    });
    expect(onlyPdf.length).toBe(1);
    expect(onlyPdf[0].source).toBe('pdf');
  });
});

describe('PDF Notes Phase 4 – Markdown-Export', () => {
  it('konvertiert HTML inklusive Formelblock, Deep-Link und Zitat sauber nach Markdown', () => {
    const html = [
      '<h1>Hauptkapitel</h1>',
      '<p>Text mit <strong>Fett</strong>, <em>Kursiv</em> und <span data-deep-link="true" data-page-index="0">[S. 1]</span>.</p>',
      '<blockquote><p>Zitiertes Fragment</p></blockquote>',
      '<pre data-formula-block="true"><code>E = mc^2</code></pre>',
      '<ul><li>Punkt A</li><li>Punkt B</li></ul>',
    ].join('');

    const md = htmlNotesToMarkdown(html);
    expect(md).toContain('# Hauptkapitel');
    expect(md).toContain('**Fett**');
    expect(md).toContain('*Kursiv*');
    expect(md).toContain('[S. 1]');
    expect(md).toContain('> Zitiertes Fragment');
    expect(md).toContain('$$\nE = mc^2\n$$');
    expect(md).toContain('- Punkt A');
  });

  it('erzeugt Obsidian/Zotero-kompatibles Markdown mit Frontmatter und optionalen Inline-Snapshots', () => {
    const baseProject = {
      pdfFileName: 'studie.pdf',
      metadata: sampleMetadata,
      documentHtml: '<p>Notiz mit #Wissenschaft und #Methodik</p>',
      pageNotesHtml: ['<p>Seite 1 Randbemerkung</p>', ''],
      highlights: sampleHighlights,
      snapshots: sampleSnapshots,
      customColorLabels: { yellow: 'Kernaussage', blue: 'Definition', green: 'Methode', red: 'Kritik', purple: 'Offen' },
    };

    const mdNoImg = buildMarkdownExport(baseProject, { includeInlineImages: false });
    expect(mdNoImg).toContain('---');
    expect(mdNoImg).toContain('title: "Erkenntnistheorie der Moderne"');
    expect(mdNoImg).toContain('authors: "Müller, Anna; Schmidt, Peter"');
    expect(mdNoImg).toContain('tags: [');
    expect(mdNoImg).toContain('"Wissenschaft"');
    expect(mdNoImg).toContain('## Seitenbezogene Notizen');
    expect(mdNoImg).toContain('## Markierungen & Zitate');
    expect(mdNoImg).toContain('(Müller 2024, S. 1)');
    expect(mdNoImg).not.toContain('data:image/png;base64,');

    const mdWithImg = buildMarkdownExport(baseProject, { includeInlineImages: true });
    expect(mdWithImg).toContain('![Abb. 1: Modellübersicht](data:image/png;base64,');
  });
});

describe('PDF Notes Phase 4 – PDF-Export', () => {
  it('schreibt echte /Subtype /Highlight Annotationen und hängt optional den Notiz-Anhang an', async () => {
    const sourcePdf = await PDFDocument.create();
    sourcePdf.addPage([595, 842]);
    sourcePdf.addPage([595, 842]);
    const savedBytes = await sourcePdf.save();
    const pdfBytes = new ArrayBuffer(savedBytes.byteLength);
    new Uint8Array(pdfBytes).set(savedBytes);

    const baseProject = {
      pdfBytes,
      pdfFileName: 'studie.pdf',
      metadata: sampleMetadata,
      documentHtml: '<h2>Fazit</h2><p>Übersicht mit Umlauten äöü und Pfeil → Test ≤ 10 ≥ 2 ± 1.</p>',
      pageNotesHtml: ['<p>Wichtige Seitennotiz auf Seite 1.</p>', ''],
      highlights: sampleHighlights,
      snapshots: [
        ...sampleSnapshots,
        {
          id: 'snap_invalid',
          pageIndex: 1,
          rect: { xPercent: 0.1, yPercent: 0.1, widthPercent: 0.2, heightPercent: 0.2 },
          imageDataUrl: 'data:image/png;base64,INVALID!!!',
          caption: 'Defekter Test-Snapshot',
          tags: [],
          createdAt: 2500,
        },
      ],
      customColorLabels: { yellow: 'Kernaussage', blue: 'Definition', green: 'Methode', red: 'Kritik', purple: 'Offen' },
    };

    // Ohne Anhang: Seitenzahl bleibt unverändert, echte Highlight-Annotation vorhanden
    const annotatedBytes = await exportNotesPdfBytes(baseProject, { includeAppendix: false });
    const annotatedDoc = await PDFDocument.load(annotatedBytes);
    expect(annotatedDoc.getPageCount()).toBe(2);

    const page0Annots = annotatedDoc.getPage(0).node.lookup(PDFName.of('Annots'));
    expect(page0Annots).toBeInstanceOf(PDFArray);
    const firstAnnot = (page0Annots as PDFArray).lookup(0);
    expect(firstAnnot).toBeInstanceOf(PDFDict);
    expect((firstAnnot as PDFDict).get(PDFName.of('Subtype'))?.toString()).toBe('/Highlight');
    expect((firstAnnot as PDFDict).get(PDFName.of('QuadPoints'))).toBeTruthy();

    // Mit Anhang: mind. 1 zusätzliche Seite, Umlaute/Mathe-Symbole & defekter Snapshot brechen nicht ab
    const withAppendixBytes = await exportNotesPdfBytes(baseProject, { includeAppendix: true });
    const withAppendixDoc = await PDFDocument.load(withAppendixBytes);
    expect(withAppendixDoc.getPageCount()).toBeGreaterThan(2);
  });
});
