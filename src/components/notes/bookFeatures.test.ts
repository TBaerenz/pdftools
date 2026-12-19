import { describe, expect, it } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import { splitBookSpreadsPdfBytes } from './bookSpreadSplitter';
import {
  buildOffsetPageLabels,
  findPageIndexByLabel,
  formatPageLabel,
  formatPageRef,
  parsePrintedPageCandidate,
  parseTypedPageReference,
  toLowerRoman,
} from './pageLabels';
import { buildMarkdownExport } from './notesMarkdownExport';
import { runCombinedNotesSearch } from './notesSearch';
import { buildCitationSuggestions, parseAuthors } from './citationFormats';
import { mergeLegacyPageNotesIntoDocument } from './notesEditorHelpers';

describe('PDF Notes – Automatische Doppelseiten-Teilung', () => {
  it('teilt Querformat-Doppelseiten sauber in linke & rechte Einzelseite und erhält Hochformat-Cover', async () => {
    const src = await PDFDocument.create();
    src.addPage([400, 600]); // Cover (Hochformat)
    src.addPage([800, 600]); // Doppelseite (2× 400×600)
    src.addPage([400, 600]); // Rückseite (Hochformat)
    const srcBytes = await src.save();

    const outBytes = await splitBookSpreadsPdfBytes(srcBytes, [false, true, false]);
    const outDoc = await PDFDocument.load(outBytes);

    expect(outDoc.getPageCount()).toBe(4);
    expect(outDoc.getPage(0).getCropBox().width).toBeCloseTo(400, 1);

    const leftBox = outDoc.getPage(1).getCropBox();
    const rightBox = outDoc.getPage(2).getCropBox();
    expect(leftBox.x).toBeCloseTo(0, 1);
    expect(leftBox.width).toBeCloseTo(400, 1);
    expect(rightBox.x).toBeCloseTo(400, 1);
    expect(rightBox.width).toBeCloseTo(400, 1);

    expect(outDoc.getPage(3).getCropBox().width).toBeCloseTo(400, 1);
  });

  it('berücksichtigt 90°-Seitenrotation beim Teilen von Doppelseiten', async () => {
    const src = await PDFDocument.create();
    const page = src.addPage([600, 800]);
    page.setRotation(degrees(90));
    const srcBytes = await src.save();

    const outBytes = await splitBookSpreadsPdfBytes(srcBytes, [true]);
    const outDoc = await PDFDocument.load(outBytes);

    expect(outDoc.getPageCount()).toBe(2);
    const p0 = outDoc.getPage(0).getCropBox();
    const p1 = outDoc.getPage(1).getCropBox();
    expect(p0.height).toBeCloseTo(400, 1);
    expect(p1.y).toBeCloseTo(400, 1);
    expect(p1.height).toBeCloseTo(400, 1);
  });
});

describe('PDF Notes – Gedruckte Buch-Seitenzahlen (PageLabels)', () => {
  it('konvertiert Vorspann in römische Kleinbuchstaben und parst Kopf-/Fußzeilen-Seitenzahlen', () => {
    expect(toLowerRoman(1)).toBe('i');
    expect(toLowerRoman(4)).toBe('iv');
    expect(toLowerRoman(14)).toBe('xiv');

    expect(parsePrintedPageCandidate('— 241 —')).toBe(241);
    expect(parsePrintedPageCandidate('S. 14')).toBe(14);
    expect(parsePrintedPageCandidate('Kapitel 3')).toBeNull();
  });

  it('berechnet Offset-Labels inkl. römischem Vorspann und löst Sucheingaben korrekt auf', () => {
    const { labels, offset } = buildOffsetPageLabels(6, 3, 1); // PDF-Seite 4 = Buchseite 1
    expect(offset).toBe(-3);
    expect(labels).toEqual(['i', 'ii', 'iii', '1', '2', '3']);

    expect(formatPageLabel(1, labels)).toBe('ii');
    expect(formatPageRef(4, labels)).toBe('S. 2');
    expect(findPageIndexByLabel('iii', labels, 6)).toBe(2);
    expect(findPageIndexByLabel('2', labels, 6)).toBe(4);
  });

  it('nutzt gedruckte Buch-Seitenzahlen in Suche und Markdown-Export', () => {
    const pageLabels = ['241', '242'];

    const results = runCombinedNotesSearch({
      query: 'Hermeneutik',
      sourceFilter: 'pdf',
      pdfPages: [{ pageIndex: 0, text: 'Zur Hermeneutik wissenschaftlicher Texte.' }],
      highlights: [],
      snapshots: [],
      documentHtml: '',
      pageNotesHtml: ['', ''],
      pageLabels,
    });
    expect(results[0].title).toBe('PDF · S. 241');

    const md = buildMarkdownExport({
      pdfFileName: 'aufsatz.pdf',
      metadata: {
        title: 'Aufsatz',
        authors: 'Weber, M.',
        year: '2023',
        doiOrSource: '',
      },
      documentHtml: '',
      pageNotesHtml: ['<p>Notiz</p>', ''],
      highlights: [
        {
          id: 'hl_1',
          pageIndex: 1,
          colorId: 'yellow',
          text: 'Wichtige These.',
          rects: [{ xPercent: 0.1, yPercent: 0.2, widthPercent: 0.5, heightPercent: 0.04 }],
          tags: [],
          linkedNoteIds: [],
          createdAt: 1,
        },
      ],
      snapshots: [],
      pageLabels,
    });

    expect(md).toContain('### Seite 241');
    expect(md).toContain('(Weber 2023, S. 242)');
  });
});

describe('PDF Notes – Auto-Seitenverweise, Zitierformate & vereinheitlichte Notizen', () => {
  it('erkennt getippte Seitenverweise wie S.143, S. 143 und römische Vorwort-Seiten', () => {
    const labels = ['i', 'ii', 'iii', 'iv', '142', '143', '144'];

    const m1 = parseTypedPageReference('Siehe dazu S.143', labels, labels.length);
    expect(m1).toMatchObject({ matchedText: 'S.143', pageIndex: 5, label: 'S. 143' });

    const m2 = parseTypedPageReference('vgl. s. 144', labels, labels.length);
    expect(m2).toMatchObject({ matchedText: 's. 144', pageIndex: 6, label: 'S. 144' });

    const m3 = parseTypedPageReference('Vorwort S.iv', labels, labels.length);
    expect(m3).toMatchObject({ matchedText: 'S.iv', pageIndex: 3, label: 'S. iv' });

    // Unbekannte römische Buchstaben oder zu große Seitenzahlen ignorieren
    expect(parseTypedPageReference('Beispiel S.xx', labels, labels.length)).toBeNull();
    expect(parseTypedPageReference('Test S.999', ['1', '2'], 2)).toBeNull();
  });

  it('generiert Zitiervorschläge für APA 7, Harvard, Deutsche Zitierweise, Chicago, MLA, IEEE und BibTeX', () => {
    const authors = parseAuthors('Müller, Anna; Schmidt, Bernd');
    expect(authors).toHaveLength(2);
    expect(authors[0]).toEqual({ last: 'Müller', first: 'Anna', initials: 'A.' });

    const suggestions = buildCitationSuggestions(
      {
        title: 'Wissenschaftliches Arbeiten',
        authors: 'Müller, Anna; Schmidt, Bernd',
        year: '2024',
        doiOrSource: '10.1000/xyz123',
        publisherOrJournal: 'Suhrkamp',
      },
      '42'
    );

    const ids = suggestions.map((s) => s.id);
    expect(ids).toEqual(['apa', 'harvard', 'de', 'chicago', 'mla', 'ieee', 'bibtex']);
    expect(suggestions.find((s) => s.id === 'apa')?.shortNote).toBe(
      '(Müller & Schmidt, 2024, S. 42)'
    );
    expect(suggestions.find((s) => s.id === 'apa')?.fullReference).toContain(
      'https://doi.org/10.1000/xyz123'
    );
    expect(suggestions.find((s) => s.id === 'bibtex')?.fullReference).toContain('@book{');
  });

  it('führt ältere Seiten-Sync-Notizen verlustfrei mit Seitenverweisen zusammen', () => {
    const merged = mergeLegacyPageNotesIntoDocument(
      '<p>Einleitung</p>',
      ['', '<p>Wichtiger Punkt</p>'],
      ['i', '14']
    );
    expect(merged).toContain('<p>Einleitung</p>');
    expect(merged).toContain('data-page-index="1"');
    expect(merged).toContain('[S. 14]');
    expect(merged).toContain('<p>Wichtiger Punkt</p>');
  });
});

