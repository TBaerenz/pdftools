import type { PdfWorkerRequest, PdfWorkerResponse } from './pdf.worker';

let workerInstance: Worker | null = null;
const pending = new Map<
  string,
  {
    resolve: (val: Uint8Array | { nameSuffix: string; bytes: Uint8Array }[]) => void;
    reject: (err: Error) => void;
  }
>();

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('./pdf.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerInstance.onmessage = (event: MessageEvent<PdfWorkerResponse>) => {
      const msg = event.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        entry.reject(new Error(msg.error));
      }
    };
    workerInstance.onerror = (err) => {
      for (const [, entry] of pending) {
        entry.reject(new Error(err.message || 'Web-Worker-Fehler'));
      }
      pending.clear();
    };
  }
  return workerInstance;
}

type WorkerPayload =
  | { action: 'split'; pdfBytes: Uint8Array; mode: 'single-pages' | 'range'; rangeString: string }
  | { action: 'split-multi'; pdfBytes: Uint8Array; ranges: string[]; combineIntoOne: boolean }
  | { action: 'merge'; files: Uint8Array[] }
  | { action: 'rotate'; pdfBytes: Uint8Array; addDegrees: 90 | 180 | 270; rangeString: string }
  | { action: 'rotate-per-page'; pdfBytes: Uint8Array; addedDegreesPerPage: number[] }
  | { action: 'crop'; pdfBytes: Uint8Array; marginsPt: { top: number; right: number; bottom: number; left: number } }
  | {
      action: 'page-numbers';
      pdfBytes: Uint8Array;
      options: {
        position: 'bottom-center' | 'bottom-right' | 'top-center';
        format: 'number' | 'of';
        startAt: number;
        fontSize: number;
      };
    }
  | {
      action: 'images-to-pdf';
      images: { bytes: Uint8Array; mimeType: 'image/jpeg' | 'image/png' }[];
      pageMode: 'fit-a4' | 'original';
    }
  | {
      action: 'sign';
      pdfBytes: Uint8Array;
      signaturePngBytes: Uint8Array;
      placement: { pageIndex: number; xPercent: number; yPercent: number; widthPercent: number };
    }
  | {
      action: 'export-edited';
      pdfBytes: Uint8Array;
      annotations: import('../types/tools').PdfTextBoxAnnotation[];
      shapes?: import('../types/tools').PdfShapeAnnotation[];
    }
  | {
      action: 'export-edited-with-companion';
      pdfBytes: Uint8Array;
      annotations: import('../types/tools').PdfTextBoxAnnotation[];
      shapes?: import('../types/tools').PdfShapeAnnotation[];
      companionPagesBlocks: import('../types/tools').CompanionBlock[][];
      arrows: import('../types/tools').CompanionArrowLink[];
      companionLineHeight?: number;
      companionWidthPt?: number;
    };

export function runPdfWorker(
  payload: WorkerPayload
): Promise<Uint8Array | { nameSuffix: string; bytes: Uint8Array }[]> {
  const id = crypto.randomUUID();
  const worker = getWorker();

  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ ...payload, id } as PdfWorkerRequest);
  });
}
