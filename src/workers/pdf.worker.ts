import {
  addPageNumbersBytes,
  cropPdfBytes,
  exportEditedPdfBytes,
  exportEditedPdfWithCompanionBytes,
  imagesToPdfBytes,
  mergePdfBytes,
  rotatePdfBytes,
  rotatePdfPerPageBytes,
  signPdfBytes,
  splitPdfBytes,
  splitPdfMultiRangeBytes,
} from '../utils/pdfCore';
import type {
  CompanionArrowLink,
  CompanionBlock,
  PdfShapeAnnotation,
  PdfTextBoxAnnotation,
} from '../types/tools';

export type PdfWorkerRequest =
  | {
      id: string;
      action: 'split';
      pdfBytes: Uint8Array;
      mode: 'single-pages' | 'range';
      rangeString: string;
    }
  | {
      id: string;
      action: 'split-multi';
      pdfBytes: Uint8Array;
      ranges: string[];
      combineIntoOne: boolean;
    }
  | {
      id: string;
      action: 'merge';
      files: Uint8Array[];
    }
  | {
      id: string;
      action: 'rotate';
      pdfBytes: Uint8Array;
      addDegrees: 90 | 180 | 270;
      rangeString: string;
    }
  | {
      id: string;
      action: 'rotate-per-page';
      pdfBytes: Uint8Array;
      addedDegreesPerPage: number[];
    }
  | {
      id: string;
      action: 'crop';
      pdfBytes: Uint8Array;
      marginsPt: { top: number; right: number; bottom: number; left: number };
    }
  | {
      id: string;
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
      id: string;
      action: 'images-to-pdf';
      images: { bytes: Uint8Array; mimeType: 'image/jpeg' | 'image/png' }[];
      pageMode: 'fit-a4' | 'original';
    }
  | {
      id: string;
      action: 'sign';
      pdfBytes: Uint8Array;
      signaturePngBytes: Uint8Array;
      placement: {
        pageIndex: number;
        xPercent: number;
        yPercent: number;
        widthPercent: number;
      };
    }
  | {
      id: string;
      action: 'export-edited';
      pdfBytes: Uint8Array;
      annotations: PdfTextBoxAnnotation[];
      shapes?: PdfShapeAnnotation[];
    }
  | {
      id: string;
      action: 'export-edited-with-companion';
      pdfBytes: Uint8Array;
      annotations: PdfTextBoxAnnotation[];
      shapes?: PdfShapeAnnotation[];
      companionPagesBlocks: CompanionBlock[][];
      arrows: CompanionArrowLink[];
      companionLineHeight?: number;
      companionWidthPt?: number;
    };

export type PdfWorkerResponse =
  | {
      id: string;
      ok: true;
      result: Uint8Array | { nameSuffix: string; bytes: Uint8Array }[];
    }
  | {
      id: string;
      ok: false;
      error: string;
    };

self.onmessage = async (event: MessageEvent<PdfWorkerRequest>) => {
  const req = event.data;
  try {
    let result: Uint8Array | { nameSuffix: string; bytes: Uint8Array }[];
    switch (req.action) {
      case 'split':
        result = await splitPdfBytes(req.pdfBytes, req.mode, req.rangeString);
        break;
      case 'split-multi':
        result = await splitPdfMultiRangeBytes(req.pdfBytes, req.ranges, req.combineIntoOne);
        break;
      case 'merge':
        result = await mergePdfBytes(req.files);
        break;
      case 'rotate':
        result = await rotatePdfBytes(req.pdfBytes, req.addDegrees, req.rangeString);
        break;
      case 'rotate-per-page':
        result = await rotatePdfPerPageBytes(req.pdfBytes, req.addedDegreesPerPage);
        break;
      case 'crop':
        result = await cropPdfBytes(req.pdfBytes, req.marginsPt);
        break;
      case 'page-numbers':
        result = await addPageNumbersBytes(req.pdfBytes, req.options);
        break;
      case 'images-to-pdf':
        result = await imagesToPdfBytes(req.images, req.pageMode);
        break;
      case 'sign':
        result = await signPdfBytes(req.pdfBytes, req.signaturePngBytes, req.placement);
        break;
      case 'export-edited':
        result = await exportEditedPdfBytes(req.pdfBytes, req.annotations, req.shapes);
        break;
      case 'export-edited-with-companion':
        result = await exportEditedPdfWithCompanionBytes(
          req.pdfBytes,
          req.annotations,
          req.companionPagesBlocks,
          req.arrows,
          req.companionLineHeight,
          req.shapes,
          req.companionWidthPt
        );
        break;
      default:
        throw new Error('Unbekannte Worker-Aktion');
    }

    const response: PdfWorkerResponse = { id: req.id, ok: true, result };
    self.postMessage(response);
  } catch (err) {
    const response: PdfWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Unbekannter Verarbeitungsfehler',
    };
    self.postMessage(response);
  }
};
