import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  addPageNumbersBytes,
  cropPdfBytes,
  exportEditedPdfBytes,
  exportEditedPdfWithCompanionBytes,
  imagesToPdfBytes,
  mergePdfBytes,
  parsePageRanges,
  rotatePdfBytes,
  rotatePdfPerPageBytes,
  signPdfBytes,
  splitPdfBytes,
  splitPdfMultiRangeBytes,
} from './pdfCore';
import { hasCompanionContent, stripHtmlToText } from './companionHtmlParser';
import type { CompanionBlock } from '../types/tools';

// Minimales gültiges 1x1 PNG (transparent) für Signatur- und Bild-Tests
const TINY_PNG_BYTES = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0,
  0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5,
  254, 2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

async function makeTestPdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Testseite ${i + 1}`, { x: 50, y: 750, size: 14 });
  }
  return await doc.save();
}

describe('pdfCore Algorithmen', () => {
  it('parst Seitenbereiche korrekt und lehnt ungültige Eingaben ab', () => {
    expect(parsePageRanges('1-2, 4', 5)).toEqual([0, 1, 3]);
    expect(parsePageRanges('', 3)).toEqual([0, 1, 2]);
    expect(() => parsePageRanges('9', 3)).toThrow();
    expect(() => parsePageRanges('1-9', 3)).toThrow();
    expect(() => parsePageRanges('1a', 5)).toThrow();
    expect(() => parsePageRanges('abc', 5)).toThrow();
    expect(() => parsePageRanges('1-2,', 5)).toThrow();
  });

  it('teilt ein 3-seitiges PDF in Einzelseiten oder einen Bereich', async () => {
    const pdf = await makeTestPdf(3);
    const singles = await splitPdfBytes(pdf, 'single-pages');
    expect(singles).toHaveLength(3);

    const range = await splitPdfBytes(pdf, 'range', '1, 3');
    expect(range).toHaveLength(1);
    const loaded = await PDFDocument.load(range[0].bytes);
    expect(loaded.getPageCount()).toBe(2);
  });

  it('teilt mehrere Seitenbereiche wahlweise in eine PDF oder separate PDFs auf', async () => {
    const pdf = await makeTestPdf(5);

    const combined = await splitPdfMultiRangeBytes(pdf, ['1-2', '4-5'], true);
    expect(combined).toHaveLength(1);
    const combinedDoc = await PDFDocument.load(combined[0].bytes);
    expect(combinedDoc.getPageCount()).toBe(4);

    const separate = await splitPdfMultiRangeBytes(pdf, ['1-2', '5'], false);
    expect(separate).toHaveLength(2);
    expect((await PDFDocument.load(separate[0].bytes)).getPageCount()).toBe(2);
    expect((await PDFDocument.load(separate[1].bytes)).getPageCount()).toBe(1);
  });

  it('fügt mehrere PDF-Dateien zusammen', async () => {
    const p1 = await makeTestPdf(2);
    const p2 = await makeTestPdf(3);
    const merged = await mergePdfBytes([p1, p2]);
    const loaded = await PDFDocument.load(merged);
    expect(loaded.getPageCount()).toBe(5);
  });

  it('dreht Seiten korrekt um 90°', async () => {
    const pdf = await makeTestPdf(2);
    const rotated = await rotatePdfBytes(pdf, 90, '1');
    const loaded = await PDFDocument.load(rotated);
    expect(loaded.getPage(0).getRotation().angle).toBe(90);
    expect(loaded.getPage(1).getRotation().angle).toBe(0);
  });

  it('dreht einzelne Seiten individuell per rotatePdfPerPageBytes', async () => {
    const pdf = await makeTestPdf(3);
    const rotated = await rotatePdfPerPageBytes(pdf, [90, 0, 270]);
    const loaded = await PDFDocument.load(rotated);
    expect(loaded.getPage(0).getRotation().angle).toBe(90);
    expect(loaded.getPage(1).getRotation().angle).toBe(0);
    expect(loaded.getPage(2).getRotation().angle).toBe(270);
  });

  it('schneidet Ränder über MediaBox/CropBox sauber zu', async () => {
    const pdf = await makeTestPdf(1);
    const cropped = await cropPdfBytes(pdf, { top: 20, right: 30, bottom: 20, left: 30 });
    const loaded = await PDFDocument.load(cropped);
    const size = loaded.getPage(0).getSize();
    expect(size.width).toBe(595 - 60);
    expect(size.height).toBe(842 - 40);
  });

  it('fügt Seitenzahlen ohne Fehler ein', async () => {
    const pdf = await makeTestPdf(2);
    const numbered = await addPageNumbersBytes(pdf, {
      position: 'bottom-center',
      format: 'of',
      startAt: 1,
      fontSize: 11,
    });
    const loaded = await PDFDocument.load(numbered);
    expect(loaded.getPageCount()).toBe(2);
  });

  it('wandelt Bilder (PNG) in eine PDF-Datei um und stempelt Unterschriften', async () => {
    const imgPdf = await imagesToPdfBytes(
      [{ bytes: TINY_PNG_BYTES, mimeType: 'image/png' }],
      'fit-a4'
    );
    const signed = await signPdfBytes(imgPdf, TINY_PNG_BYTES, {
      pageIndex: 0,
      xPercent: 0.5,
      yPercent: 0.8,
      widthPercent: 0.25,
    });
    const loaded = await PDFDocument.load(signed);
    expect(loaded.getPageCount()).toBe(1);
  });

  it('verbreitert beim PDF-Editor-Export automatisch Seiten bei Randnotizen außerhalb der Ursprungskante', async () => {
    const pdf = await makeTestPdf(1);
    const exported = await exportEditedPdfBytes(pdf, [
      {
        id: 'a1',
        pageIndex: 0,
        xPt: -120,
        yPt: -30,
        widthPt: 140,
        text: 'Linke und obere Randnotiz mit Umlauten äöüß',
        fontSize: 12,
        color: '#1d4ed8',
      },
      {
        id: 'a2',
        pageIndex: 0,
        xPt: 560,
        yPt: 820,
        widthPt: 160,
        text: 'Rechte untere Randnotiz',
        fontSize: 12,
        color: '#0f172a',
      },
    ]);

    const loaded = await PDFDocument.load(exported);
    const size = loaded.getPage(0).getSize();
    // Ursprung war 595 x 842 -> muss in beide Dimensionen vergrößert worden sein!
    expect(size.width).toBeGreaterThan(595 + 120);
    expect(size.height).toBeGreaterThan(842 + 30);
  });

  it('berücksichtigt individuellen Zeilenabstand (lineHeight) beim PDF-Editor-Export abwärtskompatibel', async () => {
    const pdf = await makeTestPdf(1);
    const compactExport = await exportEditedPdfBytes(pdf, [
      {
        id: 'lh1',
        pageIndex: 0,
        xPt: 40,
        yPt: 740,
        widthPt: 200,
        text: 'Zeile 1\nZeile 2\nZeile 3\nZeile 4',
        fontSize: 14,
        lineHeight: 1.0,
        color: '#0f172a',
      },
    ]);
    const wideExport = await exportEditedPdfBytes(pdf, [
      {
        id: 'lh2',
        pageIndex: 0,
        xPt: 40,
        yPt: 740,
        widthPt: 200,
        text: 'Zeile 1\nZeile 2\nZeile 3\nZeile 4',
        fontSize: 14,
        lineHeight: 2.8,
        color: '#0f172a',
      },
    ]);

    const compactHeight = (await PDFDocument.load(compactExport)).getPage(0).getSize().height;
    const wideHeight = (await PDFDocument.load(wideExport)).getPage(0).getSize().height;
    expect(wideHeight).toBeGreaterThan(compactHeight);
  });

  it('erkennt Begleitdokument-Inhalte korrekt und hängt lange Begleitseiten nach unten wachsend an das PDF an', async () => {
    expect(stripHtmlToText('<p></p>')).toBe('');
    expect(hasCompanionContent(['<p></p>'], [])).toBe(false);
    expect(hasCompanionContent(['<p>Notiz</p>'], [])).toBe(true);

    const pdf = await makeTestPdf(2);
    const manyBlocks: CompanionBlock[] = Array.from({ length: 70 }, (_, i) => ({
      type: i === 0 ? 'h1' : 'p',
      runs: [
        {
          text:
            i === 2
              ? 'Verankertes Wort im langen Begleitdokument für Zeile mit Pfeil'
              : `Absatz ${i + 1}: Ausführliche Begleitnotiz zur ersten PDF-Seite.`,
          anchorId: i === 2 ? 'anc_test1' : undefined,
          bold: i === 0,
        },
      ],
    }));

    const exported = await exportEditedPdfWithCompanionBytes(
      pdf,
      [],
      [manyBlocks, [{ type: 'p', runs: [{ text: 'Kurze Notiz Seite 2' }] }]],
      [
        {
          id: 'arr_1',
          anchorId: 'anc_test1',
          anchorText: 'Verankertes',
          target: { pageIndex: 0, xPercent: 0.4, yPercent: 0.35 },
          color: '#1d4ed8',
        },
      ]
    );

    const loaded = await PDFDocument.load(exported);
    expect(loaded.getPageCount()).toBe(2);
    const page1 = loaded.getPage(0).getSize();
    const page2 = loaded.getPage(1).getSize();

    // Breite enthält Begleitdokument + Lücke + PDF
    expect(page1.width).toBeGreaterThan(595 + 320);
    // Seite 1 hat 70 Absätze -> muss nach unten deutlich über 842 pt hinauswachsen!
    expect(page1.height).toBeGreaterThan(1100);
    // Seite 2 hat nur 1 kurzen Absatz -> Standardhöhe
    expect(page2.height).toBeGreaterThanOrEqual(842);
  });

  it('exportiert geometrische Formen, Markierungen (Haken, Kreuz, Linie, Pfeil, Marker) und erweitert Ränder', async () => {
    const pdf = await makeTestPdf(1);
    const exported = await exportEditedPdfBytes(
      pdf,
      [],
      [
        {
          id: 's1',
          pageIndex: 0,
          kind: 'check',
          x1Pt: 40,
          y1Pt: 40,
          x2Pt: 60,
          y2Pt: 60,
          color: '#047857',
          strokeWidth: 2,
        },
        {
          id: 's2',
          pageIndex: 0,
          kind: 'cross',
          x1Pt: 80,
          y1Pt: 40,
          x2Pt: 100,
          y2Pt: 60,
          color: '#dc2626',
        },
        {
          id: 's3',
          pageIndex: 0,
          kind: 'rect',
          x1Pt: 120,
          y1Pt: 40,
          x2Pt: 220,
          y2Pt: 90,
          color: '#1d4ed8',
        },
        {
          id: 's4',
          pageIndex: 0,
          kind: 'circle',
          x1Pt: 240,
          y1Pt: 40,
          x2Pt: 310,
          y2Pt: 110,
          color: '#7c3aed',
        },
        {
          id: 's5',
          pageIndex: 0,
          kind: 'line',
          x1Pt: 40,
          y1Pt: 140,
          x2Pt: 200,
          y2Pt: 140,
          color: '#0f172a',
        },
        {
          id: 's6',
          pageIndex: 0,
          kind: 'arrow',
          x1Pt: 40,
          y1Pt: 180,
          x2Pt: 220,
          y2Pt: 220,
          color: '#dc2626',
        },
        {
          id: 's7',
          pageIndex: 0,
          kind: 'highlight',
          x1Pt: -40,
          y1Pt: 250,
          x2Pt: 650,
          y2Pt: 270,
          color: '#eab308',
        },
      ]
    );

    const loaded = await PDFDocument.load(exported);
    const size = loaded.getPage(0).getSize();
    // Markierung reicht von x=-40 bis x=650 -> Seite muss verbreitert worden sein
    expect(size.width).toBeGreaterThan(690);
    expect(size.height).toBeGreaterThanOrEqual(842);
  });

  it('berücksichtigt eingerückte Listen (indentLevel) und benutzerdefinierte Begleitdokument-Breite (companionWidthPt)', async () => {
    const pdf = await makeTestPdf(1);
    const blocks: CompanionBlock[] = [
      { type: 'ul-li', runs: [{ text: 'Oberpunkt 1' }] },
      { type: 'ul-li', indentLevel: 1, runs: [{ text: 'Eingerückter Unterpunkt A' }] },
      { type: 'ol-li', indexInList: 1, indentLevel: 2, runs: [{ text: 'Tiefer nummerierter Punkt' }] },
    ];

    const narrowBytes = await exportEditedPdfWithCompanionBytes(
      pdf,
      [],
      [blocks],
      [],
      1.45,
      [],
      220
    );
    const wideBytes = await exportEditedPdfWithCompanionBytes(
      pdf,
      [],
      [blocks],
      [],
      1.45,
      [],
      500
    );

    const narrowWidth = (await PDFDocument.load(narrowBytes)).getPage(0).getSize().width;
    const wideWidth = (await PDFDocument.load(wideBytes)).getPage(0).getSize().width;
    expect(wideWidth - narrowWidth).toBeCloseTo(280, 1);
  });

  it('exportiert neue Formen (Dreieck, Raute, Stern), Feedback-Symbole (Frage, Hinweis) und optionale Füllung abwärtskompatibel', async () => {
    const pdf = await makeTestPdf(1);
    const exported = await exportEditedPdfBytes(
      pdf,
      [],
      [
        {
          id: 'n1',
          pageIndex: 0,
          kind: 'triangle',
          x1Pt: 40,
          y1Pt: 40,
          x2Pt: 100,
          y2Pt: 95,
          color: '#1d4ed8',
          strokeWidth: 2,
          filled: true,
        },
        {
          id: 'n2',
          pageIndex: 0,
          kind: 'diamond',
          x1Pt: 120,
          y1Pt: 40,
          x2Pt: 180,
          y2Pt: 95,
          color: '#7c3aed',
          strokeWidth: 2.5,
          filled: true,
        },
        {
          id: 'n3',
          pageIndex: 0,
          kind: 'star',
          x1Pt: 200,
          y1Pt: 40,
          x2Pt: 260,
          y2Pt: 95,
          color: '#eab308',
          strokeWidth: 2,
          filled: true,
        },
        {
          id: 'n4',
          pageIndex: 0,
          kind: 'rect',
          x1Pt: 280,
          y1Pt: 40,
          x2Pt: 340,
          y2Pt: 95,
          color: '#047857',
          filled: true,
        },
        {
          id: 'n5',
          pageIndex: 0,
          kind: 'circle',
          x1Pt: 360,
          y1Pt: 40,
          x2Pt: 420,
          y2Pt: 95,
          color: '#dc2626',
          filled: true,
        },
        {
          id: 'n6',
          pageIndex: 0,
          kind: 'question',
          x1Pt: 40,
          y1Pt: 130,
          x2Pt: 70,
          y2Pt: 160,
          color: '#1d4ed8',
        },
        {
          id: 'n7',
          pageIndex: 0,
          kind: 'exclamation',
          x1Pt: 90,
          y1Pt: 130,
          x2Pt: 120,
          y2Pt: 160,
          color: '#dc2626',
          strokeWidth: 3,
        },
        {
          id: 'n8',
          pageIndex: 0,
          kind: 'triangle',
          x1Pt: -30,
          y1Pt: 200,
          x2Pt: 30,
          y2Pt: 250,
          color: '#0f172a',
          // filled bewusst weggelassen (Abwärtskompatibilität)
        },
      ]
    );

    const loaded = await PDFDocument.load(exported);
    const size = loaded.getPage(0).getSize();
    expect(loaded.getPageCount()).toBe(1);
    expect(size.width).toBeGreaterThan(595 + 30);
    expect(size.height).toBeGreaterThanOrEqual(842);
  });
});
