/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module '@neslinesli93/qpdf-wasm' {
  interface QpdfInstance {
    callMain: (args: string[]) => number;
    FS: {
      mkdir: (path: string) => void;
      writeFile: (path: string, data: Uint8Array) => void;
      readFile: (path: string) => Uint8Array;
      unlink: (path: string) => void;
    };
  }
  export default function createQpdfModule(opts?: {
    locateFile?: (path: string) => string;
    noInitialRun?: boolean;
    print?: (text: string) => void;
    printErr?: (text: string) => void;
  }): Promise<QpdfInstance>;
}

declare module '@jspawn/ghostscript-wasm/gs.mjs' {
  export default function createGsModule(opts?: {
    locateFile?: (path: string) => string;
    print?: (text: string) => void;
    printErr?: (text: string) => void;
  }): Promise<{
    callMain: (args: string[]) => number;
    FS: {
      writeFile: (path: string, data: Uint8Array) => void;
      readFile: (path: string) => Uint8Array;
      unlink: (path: string) => void;
    };
  }>;
}

declare module 'zetajs/zetaHelper.js' {
  export class ZetaHelperMain {
    constructor(
      threadJs: string,
      options: { threadJsType?: 'classic' | 'module'; wasmPkg?: string; blockPageScroll?: boolean }
    );
    FS: {
      writeFile: (path: string, data: Uint8Array) => void;
      readFile: (path: string) => Uint8Array;
    };
    thrPort: MessagePort;
    start(cb: () => void): void;
  }
}

