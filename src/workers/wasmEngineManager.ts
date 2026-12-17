import { WASM_CACHE_NAME } from '../context/PrivacyEngineContext';

/**
 * Externe / On-Demand WASM-Asset-Pfade:
 * 1. QPDF-WASM: `/wasm/qpdf.wasm` (aus @neslinesli93/qpdf-wasm in public/wasm/)
 * 2. Ghostscript-WASM: `/wasm/gs.wasm` (aus @jspawn/ghostscript-wasm in public/wasm/)
 * 3. LibreOffice-WASM (ZetaJS): `/wasm/libreoffice/` (lokal) oder ZetaOffice CDN (`https://cdn.zetaoffice.net/zetaoffice_latest/`)
 */
const BASE_URL = import.meta.env.BASE_URL || '/';

export const WASM_ASSET_URLS = {
  qpdfWasm: `${BASE_URL}wasm/qpdf.wasm`,
  ghostscriptJs: `${BASE_URL}wasm/gs.js`,
  ghostscriptWasm: `${BASE_URL}wasm/gs.wasm`,
  zetaOfficeLocalBase: `${BASE_URL}wasm/libreoffice/`,
  zetaOfficeThreadJs: `${BASE_URL}wasm/zeta-office-thread.js`,
  zetaOfficeCdnBase: 'https://cdn.zetaoffice.net/zetaoffice_latest/',
} as const;

/**
 * Lädt eine WASM-Datei on-demand und legt sie lokal in der Browser Cache API ab,
 * damit sie beim nächsten Start (auch im Flugmodus) direkt lokal geladen werden kann.
 */
async function ensureWasmCachedAndGetUrl(assetUrl: string): Promise<string> {
  if (typeof caches === 'undefined') {
    return assetUrl;
  }

  const cache = await caches.open(WASM_CACHE_NAME);
  let cachedResponse = await cache.match(assetUrl);

  if (!cachedResponse) {
    const response = await fetch(assetUrl);
    if (!response.ok) {
      throw new Error(
        `Die lokale WASM-Datei (${assetUrl}) konnte nicht geladen werden (Status ${response.status}).`
      );
    }
    await cache.put(assetUrl, response.clone());
    cachedResponse = response;
  }

  const blob = await cachedResponse.blob();
  return URL.createObjectURL(blob);
}

/**
 * QPDF-WASM: Echte AES-256-Verschlüsselung im Browser
 */
export async function encryptPdfWithQpdf(
  pdfBytes: Uint8Array,
  userPassword: string,
  ownerPassword?: string
): Promise<Uint8Array> {
  const { default: createQpdfModule } = await import('@neslinesli93/qpdf-wasm');
  const wasmBlobUrl = await ensureWasmCachedAndGetUrl(WASM_ASSET_URLS.qpdfWasm);

  try {
    const stderrLines: string[] = [];
    const qpdf = await createQpdfModule({
      locateFile: () => wasmBlobUrl,
      printErr: (msg) => stderrLines.push(msg),
    });

    const fsApi = qpdf.FS as unknown as {
      writeFile: (p: string, d: Uint8Array) => void;
      readFile: (p: string) => Uint8Array;
    };
    fsApi.writeFile('/input.pdf', pdfBytes);
    const owner = ownerPassword?.trim() ? ownerPassword.trim() : userPassword;
    const exitCode = qpdf.callMain([
      '/input.pdf',
      '--encrypt',
      userPassword,
      owner,
      '256',
      '--',
      '/output.pdf',
    ]);

    if (exitCode !== 0) {
      throw new Error(stderrLines.join('\n') || 'QPDF-Verschlüsselung fehlgeschlagen.');
    }

    return fsApi.readFile('/output.pdf');
  } finally {
    URL.revokeObjectURL(wasmBlobUrl);
  }
}

/**
 * QPDF-WASM: Zuverlässige Entschlüsselung im Browser
 */
export async function decryptPdfWithQpdf(
  pdfBytes: Uint8Array,
  password: string
): Promise<Uint8Array> {
  const { default: createQpdfModule } = await import('@neslinesli93/qpdf-wasm');
  const wasmBlobUrl = await ensureWasmCachedAndGetUrl(WASM_ASSET_URLS.qpdfWasm);

  try {
    const stderrLines: string[] = [];
    const qpdf = await createQpdfModule({
      locateFile: () => wasmBlobUrl,
      printErr: (msg) => stderrLines.push(msg),
    });

    const fsApi = qpdf.FS as unknown as {
      writeFile: (p: string, d: Uint8Array) => void;
      readFile: (p: string) => Uint8Array;
    };
    fsApi.writeFile('/locked.pdf', pdfBytes);
    const exitCode = qpdf.callMain([
      `--password=${password}`,
      '--decrypt',
      '/locked.pdf',
      '/unlocked.pdf',
    ]);

    if (exitCode !== 0) {
      const msg = stderrLines.join(' ');
      if (msg.toLowerCase().includes('password')) {
        throw new Error('Das eingegebene Passwort stimmt nicht.');
      }
      throw new Error(msg || 'Entschlüsselung fehlgeschlagen.');
    }

    return fsApi.readFile('/unlocked.pdf');
  } finally {
    URL.revokeObjectURL(wasmBlobUrl);
  }
}

export type CompressionPreset = 'screen' | 'ebook' | 'printer';

type GsModuleInstance = {
  callMain: (args: string[]) => number;
  FS: {
    writeFile: (path: string, data: Uint8Array) => void;
    readFile: (path: string) => Uint8Array;
    unlink: (path: string) => void;
  };
};

type GsModuleFactory = (opts?: {
  locateFile?: (path: string) => string;
  print?: (text: string) => void;
  printErr?: (text: string) => void;
}) => Promise<GsModuleInstance>;

let cachedGsFactory: GsModuleFactory | null = null;
let loadingGsFactoryPromise: Promise<GsModuleFactory> | null = null;

async function getGhostscriptFactory(): Promise<GsModuleFactory> {
  if (cachedGsFactory) return cachedGsFactory;
  if (loadingGsFactoryPromise) return loadingGsFactoryPromise;

  loadingGsFactoryPromise = (async () => {
    const jsBlobUrl = await ensureWasmCachedAndGetUrl(WASM_ASSET_URLS.ghostscriptJs);
    try {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = jsBlobUrl;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () =>
          reject(new Error('Ghostscript-Laufzeit (gs.js) konnte nicht geladen werden.'));
        document.head.appendChild(script);
      });

      const factory = (window as unknown as { Module?: GsModuleFactory }).Module;
      if (typeof factory !== 'function') {
        throw new Error('Ghostscript-Modul konnte nicht initialisiert werden.');
      }
      cachedGsFactory = factory;
      return factory;
    } finally {
      URL.revokeObjectURL(jsBlobUrl);
      loadingGsFactoryPromise = null;
    }
  })();

  return loadingGsFactoryPromise;
}

/**
 * Ghostscript-WASM: Lokale PDF-Komprimierung (Vektortext bleibt scharf, Bilder werden optimiert)
 */
export async function compressPdfWithGhostscript(
  pdfBytes: Uint8Array,
  preset: CompressionPreset
): Promise<Uint8Array> {
  const createGsModule = await getGhostscriptFactory();
  const wasmBlobUrl = await ensureWasmCachedAndGetUrl(WASM_ASSET_URLS.ghostscriptWasm);

  try {
    const stderrLines: string[] = [];
    const gs = await createGsModule({
      locateFile: (file) => (file.endsWith('.wasm') ? wasmBlobUrl : file),
      printErr: (msg) => stderrLines.push(msg),
    });

    gs.FS.writeFile('/input.pdf', pdfBytes);
    const args = [
      '-sDEVICE=pdfwrite',
      '-dCompatibilityLevel=1.4',
      `-dPDFSETTINGS=/${preset}`,
      '-dNOPAUSE',
      '-dQUIET',
      '-dBATCH',
      '-sOutputFile=/compressed.pdf',
      '/input.pdf',
    ];

    const exitCode = gs.callMain(args);
    if (exitCode !== 0) {
      throw new Error(stderrLines.join('\n') || 'Ghostscript-Komprimierung fehlgeschlagen.');
    }

    return gs.FS.readFile('/compressed.pdf');
  } finally {
    URL.revokeObjectURL(wasmBlobUrl);
  }
}

/**
 * ZetaJS (LibreOffice-WASM) Konvertierung: Word/ODT & Excel/ODS -> PDF
 * Hinweis zur Einbindung externer WASM-Assets:
 * - Benötigt SharedArrayBuffer (COOP: same-origin, COEP: require-corp).
 * - Lädt ZetaHelperMain aus dem Paket `zetajs` sowie das LibreOffice-WASM-Bundle
 *   entweder aus `/wasm/libreoffice/soffice.js` (Self-Hosted) oder vom offiziellen ZetaOffice CDN.
 */
export async function convertOfficeToPdfWithZetaJs(
  fileBytes: Uint8Array,
  fileName: string,
  onStatus?: (msg: string) => void
): Promise<Uint8Array> {
  if (typeof SharedArrayBuffer === 'undefined' || !window.crossOriginIsolated) {
    throw new Error(
      'LibreOffice-WASM (ZetaJS) benötigt aktiviertes SharedArrayBuffer (COOP/COEP-Header). Öffne die App dafür in einem eigenen Browser-Tab (nicht in einem un-isolierten Vorschau-Iframe) oder stelle sicher, dass der Service Worker aktiv ist.'
    );
  }

  onStatus?.('Prüfe lokale LibreOffice-WASM-Dateien...');

  let useLocalBase = false;
  try {
    const headLocal = await fetch(`${WASM_ASSET_URLS.zetaOfficeLocalBase}soffice.js`, {
      method: 'HEAD',
    });
    useLocalBase = headLocal.ok;
  } catch {
    useLocalBase = false;
  }

  const baseUrl = useLocalBase
    ? WASM_ASSET_URLS.zetaOfficeLocalBase
    : WASM_ASSET_URLS.zetaOfficeCdnBase;

  onStatus?.('Lade LibreOffice-WASM-Engine (beim Erststart ~90 MB, danach lokal gecacht)...');
  const cache = typeof caches !== 'undefined' ? await caches.open(WASM_CACHE_NAME) : null;
  const sofficeJsUrl = `${baseUrl}soffice.js`;

  try {
    if (cache) {
      const cached = await cache.match(sofficeJsUrl);
      if (!cached) {
        const res = await fetch(sofficeJsUrl, { mode: 'cors' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await cache.put(sofficeJsUrl, res.clone());
      }
    }
  } catch (err) {
    throw new Error(
      `LibreOffice-WASM konnte nicht geladen werden (${
        err instanceof Error ? err.message : 'Netzwerk/Offline'
      }). Lege für den Offline-Erstbetrieb die ZetaOffice-WASM-Dateien unter public/wasm/libreoffice/ ab oder lade die Engine einmalig online vor.`
    );
  }

  // ZetaHelperMain erwartet ein verstecktes #qtcanvas-Element im DOM
  let qtCanvas = document.getElementById('qtcanvas') as HTMLCanvasElement | null;
  if (!qtCanvas) {
    qtCanvas = document.createElement('canvas');
    qtCanvas.id = 'qtcanvas';
    qtCanvas.className = 'hidden';
    document.body.appendChild(qtCanvas);
  }

  const zetaModule = (await import('zetajs/zetaHelper.js')) as {
    ZetaHelperMain: new (
      threadJs: string,
      options: { threadJsType?: 'classic' | 'module'; wasmPkg?: string; blockPageScroll?: boolean }
    ) => {
      FS: {
        writeFile: (path: string, data: Uint8Array) => void;
        readFile: (path: string) => Uint8Array;
      };
      thrPort: MessagePort;
      start: (cb: () => void) => void;
    };
  };

  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const isSpreadsheet = ['xlsx', 'ods', 'xls', 'csv'].includes(ext);

  return await new Promise<Uint8Array>((resolve, reject) => {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const inputPath = `/tmp/${safeName}`;
    const outputPath = `/tmp/${safeName}.pdf`;

    try {
      const zHM = new zetaModule.ZetaHelperMain(WASM_ASSET_URLS.zetaOfficeThreadJs, {
        threadJsType: 'module',
        wasmPkg: useLocalBase ? `url:${WASM_ASSET_URLS.zetaOfficeLocalBase}` : 'free',
        blockPageScroll: false,
      });

      zHM.start(() => {
        try {
          zHM.FS.writeFile(inputPath, fileBytes);
          zHM.thrPort.onmessage = (msg: MessageEvent<{ ok?: boolean; error?: string }>) => {
            if (msg.data?.ok) {
              const outBytes = zHM.FS.readFile(outputPath);
              resolve(outBytes);
            } else {
              reject(new Error(msg.data?.error || 'LibreOffice-Export fehlgeschlagen.'));
            }
          };
          zHM.thrPort.postMessage({ cmd: 'convert', inputPath, outputPath, isSpreadsheet });
        } catch (err) {
          reject(err instanceof Error ? err : new Error('ZetaJS-Konvertierung fehlgeschlagen.'));
        }
      });
    } catch (err) {
      reject(
        new Error(
          `ZetaJS-Initialisierung fehlgeschlagen: ${
            err instanceof Error ? err.message : 'Unbekannter Fehler'
          }`
        )
      );
    }
  });
}
