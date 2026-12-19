import type { ToolDefinition } from '../types/tools';

export const TOOLS_CATALOG: ToolDefinition[] = [
  // --- 3 immer sichtbare (angeheftete) Werkzeuge ---
  {
    id: 'split',
    name: 'PDF teilen',
    englishName: 'Split',
    category: 'pinned',
    pinned: true,
    shortDesc: 'Einzelne Seiten oder Seitenbereiche aus einer PDF-Datei herausschneiden.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'pdf-lib',
    engineLabel: 'Basis-JS (pdf-lib)',
    underTheHood: {
      summary: 'Klassischer JS-Vektor- & Seitenkopierer im Web Worker',
      algorithmType: 'js-vector',
      howItWorks:
        'Mit pdf-lib werden nur die ausgewählten Seitenobjekte direkt aus dem binären PDF-Container in neue PDF-Dokumente kopiert. Texte und Vektoren werden dabei nicht neu gerendert und bleiben verlustfrei scharf.',
      glossaryTerms: ['webWorker', 'vectorVsPixel', 'clientSide'],
    },
  },
  {
    id: 'merge',
    name: 'PDF zusammenfügen',
    englishName: 'Merge',
    category: 'pinned',
    pinned: true,
    shortDesc: 'Mehrere PDF-Dateien in frei wählbarer Reihenfolge zu einem Dokument verbinden.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    multipleFiles: true,
    engine: 'pdf-lib',
    engineLabel: 'Basis-JS (pdf-lib)',
    underTheHood: {
      summary: 'Reine JS-Container-Zusammenführung ohne Qualitätsverlust',
      algorithmType: 'js-vector',
      howItWorks:
        'Ein Web Worker liest die einzelnen PDF-Dateien im Arbeitsspeicher ein und überträgt deren Seiten-Bäume (inklusive Schriften und Vektorgrafiken) nacheinander in eine gemeinsame Zieldatei.',
      glossaryTerms: ['webWorker', 'vectorVsPixel', 'metadata'],
    },
  },
  {
    id: 'edit',
    name: 'PDF bearbeiten',
    englishName: 'Edit PDF',
    category: 'pinned',
    pinned: true,
    shortDesc: 'Direkt auf die Seite oder über den Rand schreiben – mit Split-Screen-Begleitdokument und Pfeilen.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'pdf-lib',
    engineLabel: 'Basis-JS (pdf-lib + pdf.js + TipTap)',
    underTheHood: {
      summary: 'Interaktives Canvas-Rendering + MediaBox-Erweiterung + SVG-Pfeil-Engine',
      algorithmType: 'js-vector',
      howItWorks:
        'Die Vorschau wird lokal über pdfjs-dist gezeichnet. Beim Speichern berechnet pdf-lib die Bounding-Box aller Textfelder – auch jener außerhalb des ursprünglichen Seitenrands – vergrößert die Seite sauber per embedPage() mit Offset und zeichnet jeden Text exakt ein.',
      glossaryTerms: ['mediabox', 'indexedDB', 'vectorVsPixel'],
    },
  },
  {
    id: 'notes',
    name: 'PDF Notes',
    englishName: 'PDF Notes',
    category: 'pinned',
    pinned: true,
    shortDesc:
      'Wissenschaftliche PDFs tiefgehend lesen, strukturieren, exzerpieren und bidirektional mit Notizen verknüpfen.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'pdfjs-dist',
    engineLabel: 'Basis-JS (pdf.js + pdf-lib + TipTap)',
    underTheHood: {
      summary: 'Virtualisierter PDF-Reader + Outliner-Notizsystem + lokale Suche',
      algorithmType: 'js-vector',
      howItWorks:
        'Große PDFs werden per Lazy-Rendering erst beim Scrollen lokal mit pdfjs-dist gezeichnet. Inhaltsverzeichnis, Markierungen, Exzerpte, Tags und Metadaten bleiben zu 100 % im Browser (IndexedDB / JSON-Projekt) und lassen sich als Markdown oder annotiertes PDF exportieren.',
      glossaryTerms: ['clientSide', 'webWorker', 'indexedDB', 'vectorVsPixel'],
    },
  },

  // --- Kategorie 1: Seiten & Größe ---
  {
    id: 'compress',
    name: 'PDF komprimieren',
    englishName: 'Compress',
    category: 'pages-size',
    shortDesc: 'Dateigröße spürbar verringern, während Texte gestochen scharf bleiben.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'ghostscript-wasm',
    engineLabel: 'Kompressions-Engine (Ghostscript-WASM)',
    underTheHood: {
      summary: 'Kompiliertes Desktop-Programm (Ghostscript) als WebAssembly',
      algorithmType: 'wasm-desktop',
      howItWorks:
        'Ghostscript läuft als echte WebAssembly-Engine lokal in einem Web Worker. Eingebettete Fotos werden je nach gewählter Stufe (Leicht / Ausgewogen / Stark) heruntergerechnet, während Vektorschriften unangetastet bleiben.',
      glossaryTerms: ['wasm', 'compression', 'dpi', 'vectorVsPixel'],
    },
  },
  {
    id: 'rotate',
    name: 'PDF drehen',
    englishName: 'Rotate PDF',
    category: 'pages-size',
    shortDesc: 'Alle oder einzelne Seiten um 90°, 180° oder 270° dauerhaft drehen.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'pdf-lib',
    engineLabel: 'Basis-JS (pdf-lib)',
    underTheHood: {
      summary: 'Blitzschnelle Änderung des Seiten-Drehwinkels in JS',
      algorithmType: 'js-vector',
      howItWorks:
        'Im PDF-Standard besitzt jede Seite ein /Rotate-Attribut. pdf-lib ändert genau diese Zahl um 90°, 180° oder 270°, ohne Pixel neu berechnen zu müssen.',
      glossaryTerms: ['clientSide', 'vectorVsPixel', 'metadata'],
    },
  },
  {
    id: 'crop',
    name: 'PDF zuschneiden',
    englishName: 'Crop PDF',
    category: 'pages-size',
    shortDesc: 'Weiße Ränder oder unerwünschte Bereiche an allen Seiten sauber abschneiden.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'pdf-lib',
    engineLabel: 'Basis-JS (pdf-lib)',
    underTheHood: {
      summary: 'Koordinaten-Anpassung der PDF-MediaBox & CropBox',
      algorithmType: 'js-vector',
      howItWorks:
        'Die neuen Ränder (Oben, Unten, Links, Rechts in mm/pt) verschieben das sichtbare Seitenrechteck (CropBox & MediaBox) jeder Seite. Inhalte außerhalb werden im Reader nicht mehr angezeigt.',
      glossaryTerms: ['mediabox', 'vectorVsPixel', 'clientSide'],
    },
  },
  {
    id: 'page-numbers',
    name: 'Seitenzahlen hinzufügen',
    englishName: 'Add Page Numbers',
    category: 'pages-size',
    shortDesc: 'Saubere Seitenzahlen (z. B. „Seite 1 von 5“) frei positioniert einfügen.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'pdf-lib',
    engineLabel: 'Basis-JS (pdf-lib)',
    underTheHood: {
      summary: 'Vektor-Textstempel per Koordinatenberechnung in JS',
      algorithmType: 'js-vector',
      howItWorks:
        'Für jede Seite berechnet ein Web Worker anhand der Seitenbreite und -höhe die Zielkoordinate (z. B. unten mittig oder unten rechts) und schreibt die Seitenzahl als echten Vektortext hinein.',
      glossaryTerms: ['webWorker', 'vectorVsPixel', 'mediabox'],
    },
  },

  // --- Kategorie 2: Konvertieren ---
  {
    id: 'pdf-to-word',
    name: 'PDF zu Word',
    englishName: 'PDF to Word',
    category: 'convert',
    shortDesc: 'Text und Absätze aus einem PDF lokal in ein bearbeitbares .docx-Dokument umwandeln.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'pdfjs-dist',
    engineLabel: 'Basis-JS (pdfjs-dist + docx)',
    underTheHood: {
      summary: 'Lokale Text-Koordinatenanalyse + OpenXML (.docx) Generierung',
      algorithmType: 'js-vector',
      howItWorks:
        'pdfjs-dist liest jede Textzeile inklusive Schriftgröße und Y-Koordinate aus der PDF-Struktur. Daraus baut die docx-Bibliothek lokal eine echte Word-Datei (.docx) mit Überschriften und Absätzen.',
      honestNote:
        'Ehrlicher Technik-Hinweis: Bei rein lokaler Browser-Umwandlung ohne Cloud-KI können sehr komplexe Mehrspalten-Layouts, verschachtelte Tabellen oder eingescannte Bilder vereinfacht dargestellt werden.',
      glossaryTerms: ['clientSide', 'webWorker', 'vectorVsPixel'],
    },
  },
  {
    id: 'word-to-pdf',
    name: 'Word / ODT zu PDF',
    englishName: 'Word/ODT to PDF',
    category: 'convert',
    shortDesc: 'Word- (.docx) und LibreOffice-Dokumente (.odt) layouttreu in PDF umwandeln.',
    acceptedExtensions: ['.docx', '.odt', '.doc', '.rtf'],
    acceptedMimeTypes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.oasis.opendocument.text',
      'application/msword',
    ],
    engine: 'zetajs-wasm',
    engineLabel: 'Office-WASM (LibreOffice / ZetaJS)',
    underTheHood: {
      summary: 'Echtes LibreOffice Writer als WebAssembly (ZetaJS)',
      algorithmType: 'wasm-desktop',
      howItWorks:
        'Über ZetaJS wird eine kompilierte LibreOffice-Engine lokal im Browser-Cache bereitgestellt und über SharedArrayBuffer im Worker ausgeführt. So werden .docx- und .odt-Dateien mit höchster Layouttreue exportiert.',
      honestNote:
        'Hinweis zum Erststart: LibreOffice-WASM wird ausschließlich von diesem lokalen Server (/wasm/libreoffice/) geladen (ohne externe CDNs) und benötigt SharedArrayBuffer (COOP/COEP-Header). Danach läuft es komplett offline aus dem Browser-Cache.',
      glossaryTerms: ['wasm', 'sharedArrayBuffer', 'coopCoep', 'browserCache'],
    },
  },
  {
    id: 'excel-to-pdf',
    name: 'Excel / ODS zu PDF',
    englishName: 'Excel/ODS to PDF',
    category: 'convert',
    shortDesc: 'Tabellen (.xlsx, .ods) sauber auf PDF-Seiten exportieren.',
    acceptedExtensions: ['.xlsx', '.ods', '.xls', '.csv'],
    acceptedMimeTypes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.oasis.opendocument.spreadsheet',
      'text/csv',
    ],
    engine: 'zetajs-wasm',
    engineLabel: 'Office-WASM (LibreOffice / ZetaJS)',
    underTheHood: {
      summary: 'Echtes LibreOffice Calc als WebAssembly (ZetaJS)',
      algorithmType: 'wasm-desktop',
      howItWorks:
        'LibreOffice Calc öffnet deine Tabelle direkt im virtuellen Speicher des Browsers, berechnet Formeln und Spaltenbreiten und druckt das Ergebnis lokal als PDF-Datei.',
      honestNote:
        'Hinweis: Nutzt dieselbe lokal gecachte LibreOffice-WASM-Engine wie Word/ODT zu PDF und benötigt aktivierte COOP/COEP-Header für SharedArrayBuffer.',
      glossaryTerms: ['wasm', 'sharedArrayBuffer', 'coopCoep', 'browserCache'],
    },
  },
  {
    id: 'jpg-to-pdf',
    name: 'JPG zu PDF',
    englishName: 'JPG to PDF',
    category: 'convert',
    shortDesc: 'Einzelne oder mehrere Fotos (JPG / PNG) in eine gemeinsame PDF-Datei packen.',
    acceptedExtensions: ['.jpg', '.jpeg', '.png'],
    acceptedMimeTypes: ['image/jpeg', 'image/png'],
    multipleFiles: true,
    engine: 'pdf-lib',
    engineLabel: 'Basis-JS (pdf-lib)',
    underTheHood: {
      summary: 'Direkte Bild-Einbettung in JS ohne Qualitätsverlust',
      algorithmType: 'js-canvas',
      howItWorks:
        'Jedes Bild wird direkt als Byte-Stream in eine neue PDF-Seite eingebettet (wählbar als Originalgröße oder eingepasst auf DIN A4 Hoch-/Querformat).',
      glossaryTerms: ['dpi', 'vectorVsPixel', 'clientSide'],
    },
  },
  {
    id: 'pdf-to-jpg',
    name: 'PDF zu JPG',
    englishName: 'PDF to JPG',
    category: 'convert',
    shortDesc: 'Jede PDF-Seite als Bild (JPG) exportieren – wahlweise gebündelt als ZIP.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'pdfjs-dist',
    engineLabel: 'Basis-JS (pdfjs-dist + JSZip)',
    underTheHood: {
      summary: 'Lokales Pixel-Rendering auf HTML5-Canvas + ZIP-Packer',
      algorithmType: 'js-canvas',
      howItWorks:
        'pdfjs-dist zeichnet jede PDF-Seite in der gewählten DPI-Auflösung (72, 150 oder 300 DPI) auf ein unsichtbares Canvas-Element, wandelt es in JPG um und packt alle Bilder lokal mit JSZip.',
      glossaryTerms: ['dpi', 'vectorVsPixel', 'clientSide'],
    },
  },

  // --- Kategorie 3: Sicherheit & Unterschrift ---
  {
    id: 'sign',
    name: 'PDF unterschreiben',
    englishName: 'Sign PDF',
    category: 'security',
    shortDesc: 'Unterschrift zeichnen oder hochladen (mit optionaler Hintergrund-Freistellung) und platzieren.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'pdf-lib',
    engineLabel: 'Basis-JS (HTML5-Canvas + pdf-lib)',
    underTheHood: {
      summary: 'Pixel-Freistellung per Canvas + Vektor-Einbettung via pdf-lib',
      algorithmType: 'js-canvas',
      howItWorks:
        'Deine gezeichnete oder hochgeladene Signatur wird per HTML5-Canvas bearbeitet (helle Papier-Hintergründe können direkt transparent freigestellt werden) und anschließend als PNG mit Alphakanal exakt an der gewählten Stelle in das PDF gestempelt.',
      glossaryTerms: ['clientSide', 'vectorVsPixel', 'mediabox'],
    },
  },
  {
    id: 'protect',
    name: 'PDF schützen',
    englishName: 'Protect PDF',
    category: 'security',
    shortDesc: 'PDF-Datei mit starker AES-256-Verschlüsselung und Passwort sichern.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'qpdf-wasm',
    engineLabel: 'Krypto-Engine (QPDF-WASM)',
    underTheHood: {
      summary: 'Kompiliertes C++-Werkzeug (QPDF) als WebAssembly für echte AES-256-Verschlüsselung',
      algorithmType: 'wasm-desktop',
      howItWorks:
        'QPDF wird als WebAssembly-Modul im Browser ausgeführt. Deine Datei landet im virtuellen Arbeitsspeicher von Emscripten und wird dort mit echter 256-Bit-AES-Verschlüsselung gesichert – das Passwort verlässt niemals dein Gerät.',
      glossaryTerms: ['wasm', 'aes256', 'clientSide'],
    },
  },
  {
    id: 'unlock',
    name: 'PDF entsperren',
    englishName: 'Unlock PDF',
    category: 'security',
    shortDesc: 'Passwortschutz einer berechtigten PDF-Datei mit bekanntem Passwort dauerhaft entfernen.',
    acceptedExtensions: ['.pdf'],
    acceptedMimeTypes: ['application/pdf'],
    engine: 'qpdf-wasm',
    engineLabel: 'Krypto-Engine (QPDF-WASM)',
    underTheHood: {
      summary: 'Lokale Entschlüsselung per QPDF-WebAssembly',
      algorithmType: 'wasm-desktop',
      howItWorks:
        'Mit deinem eingegebenen Passwort entschlüsselt QPDF-WASM die PDF-Streams direkt im Browser-Arbeitsspeicher und schreibt eine neue, unverschlüsselte Kopie.',
      glossaryTerms: ['wasm', 'aes256', 'clientSide'],
    },
  },
];

export const TOOL_CATEGORIES_META = {
  'pages-size': {
    label: 'Seiten & Größe',
    tools: TOOLS_CATALOG.filter((t) => t.category === 'pages-size'),
  },
  convert: {
    label: 'Konvertieren',
    tools: TOOLS_CATALOG.filter((t) => t.category === 'convert'),
  },
  security: {
    label: 'Sicherheit & Unterschrift',
    tools: TOOLS_CATALOG.filter((t) => t.category === 'security'),
  },
} as const;
