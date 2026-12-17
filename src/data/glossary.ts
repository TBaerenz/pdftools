export interface GlossaryEntry {
  term: string;
  shortTitle: string;
  explanation: string;
  example?: string;
}

export const GLOSSARY: Record<string, GlossaryEntry> = {
  wasm: {
    term: 'WebAssembly (WASM)',
    shortTitle: 'WebAssembly (WASM)',
    explanation:
      'Ein superschnelles Programm-Format direkt im Browser. Damit können echte Desktop-Programme (wie LibreOffice oder QPDF) komplett auf deinem eigenen Gerät laufen, ohne dass ein Server nötig ist.',
    example: 'Ähnlich wie ein übersetztes Programm, das direkt in deinem Browser-Tab ausgeführt wird.',
  },
  browserCache: {
    term: 'Browser-Cache',
    shortTitle: 'Browser-Cache (Zwischenspeicher)',
    explanation:
      'Ein geschützter Speicherbereich deines Browsers auf deiner Festplatte. Dort speichert die App einmal geladene Werkzeuge, damit sie beim nächsten Mal sofort starten – sogar im Flugmodus.',
  },
  webWorker: {
    term: 'Web Worker',
    shortTitle: 'Web Worker (Hintergrund-Arbeiter)',
    explanation:
      'Ein zweiter Arbeitsbereich im Browser, der schwere Rechenaufgaben im Hintergrund erledigt. Deshalb kannst du weiterklicken und lesen, ohne dass die Webseite einfriert.',
  },
  clientSide: {
    term: 'Client-Side',
    shortTitle: 'Client-Side (Lokal auf deinem Gerät)',
    explanation:
      'Bedeutet „auf der Seite des Nutzers“. Alle Berechnungen passieren auf deinem eigenen Laptop, Tablet oder Handy – nicht auf einem fremden Server im Internet.',
  },
  compression: {
    term: 'Komprimierung',
    shortTitle: 'Komprimierung (Dateigröße verkleinern)',
    explanation:
      'Große Bilder in einer PDF-Datei werden sparsamer gespeichert und unnötige Zwischeninfos entfernt, damit die Datei weniger Speicherplatz braucht – Buchstaben bleiben dabei gestochen scharf.',
  },
  aes256: {
    term: 'AES-256-Verschlüsselung',
    shortTitle: 'AES-256-Verschlüsselung',
    explanation:
      'Ein weltweit anerkannter, extrem sicherer Verschlüsselungs-Standard. Ohne das richtige Passwort sieht die Datei nur nach unlesbarem Datensalat aus.',
  },
  dpi: {
    term: 'DPI / Auflösung',
    shortTitle: 'DPI (Punkte pro Zoll)',
    explanation:
      'Gibt an, wie viele Bildpunkte pro 2,54 cm (1 Zoll) gespeichert werden. 72–150 DPI reichen für Bildschirme; 300 DPI ergeben gestochen scharfe Ausdrucke.',
  },
  metadata: {
    term: 'Metadaten',
    shortTitle: 'Metadaten (Infos über die Datei)',
    explanation:
      'Versteckte Zusatzinfos in einer Datei, zum Beispiel wer das Dokument erstellt hat, mit welchem Programm und an welchem Datum.',
  },
  mediabox: {
    term: 'MediaBox / Seitenränder',
    shortTitle: 'MediaBox (Seitenrahmen im PDF)',
    explanation:
      'Ein unsichtbares Rechteck in der PDF-Datei, das genau festlegt, wie breit und hoch eine Seite ist. Beim Zuschneiden oder Erweitern wird einfach dieser Rahmen angepasst.',
  },
  vectorVsPixel: {
    term: 'Vektor vs. Pixel',
    shortTitle: 'Vektor vs. Pixel',
    explanation:
      'Pixelbilder (wie JPG) bestehen aus kleinen Farbpunkten und werden beim Heranzoomen irgendwann unscharf. Vektoren (wie PDF-Texte) sind mathematische Linien und bleiben immer perfekt scharf.',
  },
  sharedArrayBuffer: {
    term: 'SharedArrayBuffer',
    shortTitle: 'SharedArrayBuffer (Gemeinsamer Arbeitsspeicher)',
    explanation:
      'Ein spezieller schneller Arbeitsspeicher im Browser, über den mehrere Web Worker gleichzeitig Daten austauschen können. Große Desktop-Engines wie LibreOffice-WASM nutzen ihn für mehr Tempo.',
  },
  coopCoep: {
    term: 'COOP / COEP',
    shortTitle: 'COOP / COEP (Sicherheits-Header)',
    explanation:
      'Zwei Sicherheitsregeln des Browsers, die den eigenen Tab streng von fremden Webseiten isolieren. Erst wenn diese Schutzmauer steht, schaltet der Browser SharedArrayBuffer frei.',
  },
  indexedDB: {
    term: 'IndexedDB',
    shortTitle: 'IndexedDB (Lokale Browser-Datenbank)',
    explanation:
      'Eine kleine Datenbank direkt in deinem Browser. Darin kannst du deine PDF-Projekte samt Begleitdokument speichern, ohne dass je etwas hochgeladen wird.',
  },
  serviceWorker: {
    term: 'Service Worker',
    shortTitle: 'Service Worker (Offline-Helfer)',
    explanation:
      'Ein kleiner Helfer im Hintergrund deines Browsers, der die App-Dateien abfängt und aus dem lokalen Speicher liefert – dadurch funktioniert die Seite auch komplett ohne Internet.',
  },
};
