import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Erzeugt ein echtes, mehrseitiges Beispiel-PDF komplett lokal im Arbeitsspeicher,
 * damit Schülerinnen und Schüler jedes Werkzeug sofort testen können (auch ohne eigene Datei).
 */
export async function createSampleGermanPdf(): Promise<File> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pagesContent = [
    {
      title: 'Beispiel-Dokument: Klimawandel und erneuerbare Energien',
      body: [
        'Seite 1 - Einführung und Überblick',
        '',
        'Dieses PDF wurde zu 100 % lokal in deinem Browser erzeugt.',
        'Keine einzige Information wurde an einen Server gesendet.',
        '',
        'Du kannst dieses Dokument direkt zum Teilen, Drehen, Komprimieren,',
        'Unterschreiben, Verschlüsseln oder für Randnotizen im PDF-Editor nutzen.',
      ],
    },
    {
      title: 'Kapitel 2: Solar- und Windenergie im Vergleich',
      body: [
        'Seite 2 - Wichtige Kennzahlen für das Referat',
        '',
        'Photovoltaik wandelt Sonnenlicht direkt in elektrischen Strom um.',
        'Windkraftanlagen nutzen die Bewegungsenergie der Luftströmungen.',
        '',
        'Tipp für den PDF-Editor: Öffne das Begleitdokument links und ziehe',
        'einen Pfeil von deinem Kommentar direkt auf diesen Absatz.',
      ],
    },
    {
      title: 'Kapitel 3: Zusammenfassung & Checkliste',
      body: [
        'Seite 3 - Abschluss und Prüfung',
        '',
        '1. Flugmodus-Test: WLAN ausschalten und Werkzeuge weiter nutzen.',
        '2. Netzwerk-Tab (F12): Prüfen, dass 0 Bytes Dokumentdaten hochgeladen werden.',
        '3. Fertige PDF-Datei sicher lokal herunterladen.',
      ],
    },
  ];

  for (const item of pagesContent) {
    const page = doc.addPage([595.28, 841.89]);
    const { height } = page.getSize();

    page.drawText(item.title, {
      x: 56,
      y: height - 76,
      size: 16,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    });

    page.drawLine({
      start: { x: 56, y: height - 88 },
      end: { x: 539, y: height - 88 },
      thickness: 1,
      color: rgb(0.8, 0.84, 0.9),
    });

    item.body.forEach((line, idx) => {
      if (!line) return;
      page.drawText(line, {
        x: 56,
        y: height - 124 - idx * 24,
        size: 12,
        font,
        color: rgb(0.2, 0.25, 0.33),
      });
    });
  }

  const bytes = await doc.save();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy.buffer], 'Beispiel_Referat_LokalPDF.pdf', {
    type: 'application/pdf',
  });
}
