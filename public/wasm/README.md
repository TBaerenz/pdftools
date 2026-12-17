# Lokale WASM-Engines (`public/wasm/`)

Dieses Verzeichnis enthält (oder lädt on-demand) die kompilierten WebAssembly-Engines für Werkzeuge, die über reines JavaScript hinausgehen:

1. **QPDF-WASM (`qpdf.wasm`)** – ~1,3 MB  
   Quelle: `@neslinesli93/qpdf-wasm`  
   Eingesetzt für: **PDF schützen** (echte AES-256-Verschlüsselung) und **PDF entsperren**.

2. **Ghostscript-WASM (`gs.wasm`)** – ~16 MB  
   Quelle: `@jspawn/ghostscript-wasm`  
   Eingesetzt für: **PDF komprimieren** (Neuberechnung eingebetteter Bilder bei Erhalt scharfer Vektortexte).

3. **LibreOffice-WASM via ZetaJS (`/wasm/libreoffice/` oder ZetaOffice CDN)**  
   Quelle: `zetajs` + ZetaOffice WASM-Build (`soffice.wasm`, `soffice.data`, `soffice.js`)  
   Eingesetzt für: **Word / ODT zu PDF** und **Excel / ODS zu PDF**.  
   *Hinweis:* Benötigt `SharedArrayBuffer` (COOP/COEP-Header). Falls keine lokalen `soffice.*`-Dateien hinterlegt sind, versucht die App (mit vorherigem Nutzerhinweis) das offizielle ZetaOffice-CDN zu laden und lokal im Browser-Cache (`Cache API`) für die Offline-Nutzung zu sichern.
