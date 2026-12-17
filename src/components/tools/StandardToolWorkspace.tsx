import React, { useEffect, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowDown,
  ArrowUp,
  Archive,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { ToolDefinition } from '../../types/tools';
import { usePrivacyEngine } from '../../context/PrivacyEngineContext';
import { ToolHeader } from '../common/ToolHeader';
import { FileDropZone } from '../common/FileDropZone';
import { LongHoverTooltip } from '../common/LongHoverTooltip';
import { downloadBytes, formatBytes, stripExtension } from '../../utils/download';
import { parsePageRanges } from '../../utils/pdfCore';
import { runPdfWorker } from '../../workers/workerClient';
import { loadPdfDocument, pdfToDocxBytes, pdfToJpgZipBytes } from '../../utils/pdfJsHelper';
import {
  compressPdfWithGhostscript,
  convertOfficeToPdfWithZetaJs,
  decryptPdfWithQpdf,
  encryptPdfWithQpdf,
  type CompressionPreset,
} from '../../workers/wasmEngineManager';
import { SignToolPanel } from './SignToolPanel';
import { CropPreviewBox } from './CropPreviewBox';
import { PdfThumbnail } from './PdfThumbnail';

interface LoadedFileItem {
  id: string;
  file: File;
  bytes: Uint8Array;
  pageCount?: number;
}

interface ResultSummary {
  message: string;
  files: { name: string; bytes: Uint8Array; mimeType: string }[];
}

export const StandardToolWorkspace: React.FC<{ tool: ToolDefinition }> = ({ tool }) => {
  const { setActiveEngine, addProcessedBytes, startProcessing, stopProcessing, isProcessing } =
    usePrivacyEngine();

  const [files, setFiles] = useState<LoadedFileItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ResultSummary | null>(null);

  // Tool-spezifische Optionen
  const [splitMode, setSplitMode] = useState<'single-pages' | 'range'>('range');
  const [splitRanges, setSplitRanges] = useState<{ id: string; value: string }[]>(() => [
    { id: crypto.randomUUID(), value: '1-2' },
  ]);
  const [splitChoiceOpen, setSplitChoiceOpen] = useState(false);
  const [rotateRange, setRotateRange] = useState('');
  const [rotateDeg, setRotateDeg] = useState<90 | 180 | 270>(90);
  const [cropMm, setCropMm] = useState({ top: 10, right: 10, bottom: 10, left: 10 });
  const [pageNumPos, setPageNumPos] = useState<'bottom-center' | 'bottom-right' | 'top-center'>(
    'bottom-center'
  );
  const [pageNumFormat, setPageNumFormat] = useState<'number' | 'of'>('of');
  const [pageNumStart, setPageNumStart] = useState(1);
  const [pageNumSize, setPageNumSize] = useState(11);
  const [compressPreset, setCompressPreset] = useState<CompressionPreset>('ebook');
  const [jpgToPdfMode, setJpgToPdfMode] = useState<'fit-a4' | 'original'>('fit-a4');
  const [pdfToJpgDpi, setPdfToJpgDpi] = useState<72 | 150 | 300>(150);
  const [password, setPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Drag & Drop State für Mehrdatei-Listen (Merge PDF) mit blauer Einfügelinie
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [fileDropIndex, setFileDropIndex] = useState<number | null>(null);

  // Drag & Drop State für verschiebbare Seitenbereiche bei Split PDF
  const [rangeDragIndex, setRangeDragIndex] = useState<number | null>(null);
  const [rangeDropIndex, setRangeDropIndex] = useState<number | null>(null);
  const [activeRangeGripIdx, setActiveRangeGripIdx] = useState<number | null>(null);

  // Reset beim Werkzeugwechsel
  useEffect(() => {
    setFiles([]);
    setErrorMsg(null);
    setStatusMsg(null);
    setResult(null);
    setPassword('');
    setOwnerPassword('');
    setSplitRanges([{ id: crypto.randomUUID(), value: '1-2' }]);
    setSplitChoiceOpen(false);
    setRotateRange('');
    setDragIndex(null);
    setFileDropIndex(null);
    setRangeDragIndex(null);
    setRangeDropIndex(null);
    setActiveRangeGripIdx(null);
    setActiveEngine(tool.engine);
  }, [tool.id, tool.engine, setActiveEngine]);

  const handleFilesSelected = async (selected: File[]) => {
    setErrorMsg(null);
    setResult(null);

    const loaded: LoadedFileItem[] = [];
    for (const file of selected) {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let pageCount: number | undefined;
      if (file.name.toLowerCase().endsWith('.pdf') && tool.id !== 'unlock') {
        try {
          const doc = await loadPdfDocument(bytes);
          pageCount = doc.numPages;
        } catch {
          // Z. B. verschlüsseltes PDF oder geschütztes Format
        }
      }
      loaded.push({ id: crypto.randomUUID(), file, bytes, pageCount });
    }

    if (tool.multipleFiles) {
      setFiles((prev) => [...prev, ...loaded]);
    } else {
      setFiles(loaded.slice(0, 1));
    }
  };

  const moveFile = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= files.length) return;
    setFiles((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const reorderFile = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= files.length ||
      toIndex >= files.length
    ) {
      return;
    }
    setFiles((prev) => {
      const next = [...prev];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return next;
    });
    setResult(null);
  };

  const removeFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    setResult(null);
  };

  const getSplitRangeError = (rawVal: string): string | null => {
    const trimmed = rawVal.trim();
    if (!trimmed) return null;
    const maxPages = files[0]?.pageCount ?? 1_000_000;
    try {
      parsePageRanges(trimmed, maxPages);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Ungültiger Seitenbereich.';
    }
  };

  const reorderSplitRange = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= splitRanges.length ||
      toIndex >= splitRanges.length
    ) {
      return;
    }
    setSplitRanges((prev) => {
      const next = [...prev];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return next;
    });
  };

  const executeSplitMulti = async (combineIntoOne: boolean) => {
    if (files.length === 0) return;
    setSplitChoiceOpen(false);
    setErrorMsg(null);
    setResult(null);

    const primary = files[0];
    const baseName = stripExtension(primary.file.name);
    const validRanges = splitRanges.map((r) => r.value.trim()).filter(Boolean);

    startProcessing(`Verarbeite lokal mit ${tool.engineLabel}...`, false);
    try {
      const parts = (await runPdfWorker({
        action: 'split-multi',
        pdfBytes: primary.bytes,
        ranges: validRanges,
        combineIntoOne,
      })) as { nameSuffix: string; bytes: Uint8Array }[];

      addProcessedBytes(primary.bytes.byteLength);

      if (combineIntoOne) {
        const singleOut = {
          name: `${baseName}_bereiche.pdf`,
          bytes: parts[0].bytes,
          mimeType: 'application/pdf',
        };
        setResult({
          message: `${validRanges.length} Seitenbereiche lokal in einer gemeinsamen PDF-Datei gespeichert.`,
          files: [singleOut],
        });
        downloadBytes(singleOut.bytes, singleOut.name, singleOut.mimeType);
      } else {
        const zip = new JSZip();
        const individualOutputs = parts.map((p) => {
          const fileName = `${baseName}${p.nameSuffix}.pdf`;
          zip.file(fileName, p.bytes);
          return {
            name: fileName,
            bytes: p.bytes,
            mimeType: 'application/pdf',
          };
        });
        const zipBytes = await zip.generateAsync({ type: 'uint8array' });
        const zipOut = {
          name: `${baseName}_bereiche.zip`,
          bytes: zipBytes,
          mimeType: 'application/zip',
        };
        setResult({
          message: `${parts.length} separate PDF-Dateien erstellt und lokal als ZIP verpackt.`,
          files: [zipOut, ...individualOutputs],
        });
        downloadBytes(zipOut.bytes, zipOut.name, zipOut.mimeType);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verarbeitung fehlgeschlagen.');
    } finally {
      setStatusMsg(null);
      stopProcessing();
    }
  };

  const runAction = async () => {
    if (files.length === 0) return;
    setErrorMsg(null);
    setResult(null);

    if (tool.id === 'split' && splitMode === 'range') {
      const hasAnyError = splitRanges.some((r) => getSplitRangeError(r.value) !== null);
      if (hasAnyError) {
        setErrorMsg('Bitte korrigiere die rot markierten Seitenbereiche.');
        return;
      }
      const validRanges = splitRanges.map((r) => r.value.trim()).filter(Boolean);
      if (validRanges.length === 0) {
        setErrorMsg('Bitte gib mindestens einen Seitenbereich ein (z. B. 1-2).');
        return;
      }
      if (validRanges.length > 1) {
        setSplitChoiceOpen(true);
        return;
      }
    }

    const totalInputBytes = files.reduce((acc, f) => acc + f.bytes.byteLength, 0);
    const primary = files[0];
    const baseName = stripExtension(primary.file.name);
    const isWasm =
      tool.engine === 'qpdf-wasm' ||
      tool.engine === 'ghostscript-wasm' ||
      tool.engine === 'zetajs-wasm';

    startProcessing(`Verarbeite lokal mit ${tool.engineLabel}...`, isWasm);

    try {
      let outputs: { name: string; bytes: Uint8Array; mimeType: string }[] = [];
      let message = 'Fertig! Alle Schritte wurden zu 100 % lokal in deinem Browser ausgeführt.';

      switch (tool.id) {
        case 'split': {
          const singleRange = splitRanges.map((r) => r.value.trim()).filter(Boolean)[0] || '';
          const parts = (await runPdfWorker({
            action: 'split',
            pdfBytes: primary.bytes,
            mode: splitMode,
            rangeString: singleRange,
          })) as { nameSuffix: string; bytes: Uint8Array }[];
          outputs = parts.map((p) => ({
            name: `${baseName}${p.nameSuffix}.pdf`,
            bytes: p.bytes,
            mimeType: 'application/pdf',
          }));
          message = `${outputs.length} PDF-Datei(en) lokal erstellt.`;
          break;
        }

        case 'merge': {
          if (files.length < 2) {
            throw new Error('Bitte wähle mindestens 2 PDF-Dateien zum Zusammenfügen aus.');
          }
          const merged = (await runPdfWorker({
            action: 'merge',
            files: files.map((f) => f.bytes),
          })) as Uint8Array;
          outputs = [{ name: `${baseName}_zusammengefuegt.pdf`, bytes: merged, mimeType: 'application/pdf' }];
          message = `${files.length} PDF-Dateien erfolgreich verbunden.`;
          break;
        }

        case 'rotate': {
          const rotated = (await runPdfWorker({
            action: 'rotate',
            pdfBytes: primary.bytes,
            addDegrees: rotateDeg,
            rangeString: rotateRange,
          })) as Uint8Array;
          outputs = [{ name: `${baseName}_gedreht.pdf`, bytes: rotated, mimeType: 'application/pdf' }];
          message = `Seiten lokal um ${rotateDeg}° gedreht.`;
          break;
        }

        case 'crop': {
          const mmToPt = 2.83465;
          const cropped = (await runPdfWorker({
            action: 'crop',
            pdfBytes: primary.bytes,
            marginsPt: {
              top: cropMm.top * mmToPt,
              right: cropMm.right * mmToPt,
              bottom: cropMm.bottom * mmToPt,
              left: cropMm.left * mmToPt,
            },
          })) as Uint8Array;
          outputs = [{ name: `${baseName}_zugeschnitten.pdf`, bytes: cropped, mimeType: 'application/pdf' }];
          message = 'Seitenränder (MediaBox & CropBox) lokal zugeschnitten.';
          break;
        }

        case 'page-numbers': {
          const numbered = (await runPdfWorker({
            action: 'page-numbers',
            pdfBytes: primary.bytes,
            options: {
              position: pageNumPos,
              format: pageNumFormat,
              startAt: pageNumStart,
              fontSize: pageNumSize,
            },
          })) as Uint8Array;
          outputs = [{ name: `${baseName}_seitenzahlen.pdf`, bytes: numbered, mimeType: 'application/pdf' }];
          message = 'Seitenzahlen lokal hinzugefügt.';
          break;
        }

        case 'jpg-to-pdf': {
          const images = files.map((f) => ({
            bytes: f.bytes,
            mimeType: (f.file.type === 'image/png' || f.file.name.toLowerCase().endsWith('.png')
              ? 'image/png'
              : 'image/jpeg') as 'image/jpeg' | 'image/png',
          }));
          const pdfOut = (await runPdfWorker({
            action: 'images-to-pdf',
            images,
            pageMode: jpgToPdfMode,
          })) as Uint8Array;
          outputs = [{ name: `${baseName}_bilder.pdf`, bytes: pdfOut, mimeType: 'application/pdf' }];
          message = `${images.length} Bild(er) in eine PDF-Datei umgewandelt.`;
          break;
        }

        case 'pdf-to-jpg': {
          const res = await pdfToJpgZipBytes(primary.bytes, pdfToJpgDpi, 0.9, (cur, tot) => {
            setStatusMsg(`Rendere Seite ${cur} von ${tot} lokal auf Canvas...`);
          });
          if (res.singleImageBytes) {
            outputs = [{ name: `${baseName}.jpg`, bytes: res.singleImageBytes, mimeType: 'image/jpeg' }];
            message = `1 Seite mit ${pdfToJpgDpi} DPI als JPG exportiert.`;
          } else {
            outputs = [{ name: `${baseName}_bilder.zip`, bytes: res.zipBytes, mimeType: 'application/zip' }];
            message = `${res.pageCount} Seiten mit ${pdfToJpgDpi} DPI gerendert und als ZIP verpackt.`;
          }
          break;
        }

        case 'pdf-to-word': {
          const docxBytes = await pdfToDocxBytes(primary.bytes, (cur, tot) => {
            setStatusMsg(`Analysiere Text auf Seite ${cur} von ${tot}...`);
          });
          outputs = [
            {
              name: `${baseName}.docx`,
              bytes: docxBytes,
              mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            },
          ];
          message = 'Word-Dokument (.docx) lokal im Browser erzeugt.';
          break;
        }

        case 'compress': {
          setStatusMsg('Lade & starte Ghostscript-WASM lokal...');
          const compressed = await compressPdfWithGhostscript(primary.bytes, compressPreset);
          const savedPct = Math.max(
            0,
            Math.round(((primary.bytes.byteLength - compressed.byteLength) / primary.bytes.byteLength) * 100)
          );
          outputs = [{ name: `${baseName}_komprimiert.pdf`, bytes: compressed, mimeType: 'application/pdf' }];
          message = `Komprimiert: ${formatBytes(primary.bytes.byteLength)} → ${formatBytes(
            compressed.byteLength
          )} (${savedPct} % gespart).`;
          break;
        }

        case 'protect': {
          if (!password.trim()) {
            throw new Error('Bitte gib ein Passwort zum Verschlüsseln ein.');
          }
          setStatusMsg('Verschlüssele mit QPDF-WASM (AES-256)...');
          const encrypted = await encryptPdfWithQpdf(primary.bytes, password, ownerPassword);
          outputs = [{ name: `${baseName}_geschuetzt.pdf`, bytes: encrypted, mimeType: 'application/pdf' }];
          message = 'PDF erfolgreich lokal mit AES-256 verschlüsselt.';
          break;
        }

        case 'unlock': {
          if (!password.trim()) {
            throw new Error('Bitte gib das aktuelle PDF-Passwort ein.');
          }
          setStatusMsg('Entschlüssele lokal mit QPDF-WASM...');
          const decrypted = await decryptPdfWithQpdf(primary.bytes, password);
          outputs = [{ name: `${baseName}_entsperrt.pdf`, bytes: decrypted, mimeType: 'application/pdf' }];
          message = 'Passwortschutz erfolgreich lokal entfernt.';
          break;
        }

        case 'word-to-pdf':
        case 'excel-to-pdf': {
          const pdfOut = await convertOfficeToPdfWithZetaJs(primary.bytes, primary.file.name, (msg) =>
            setStatusMsg(msg)
          );
          outputs = [{ name: `${baseName}.pdf`, bytes: pdfOut, mimeType: 'application/pdf' }];
          message = 'Office-Dokument lokal über LibreOffice-WASM als PDF exportiert.';
          break;
        }
      }

      addProcessedBytes(totalInputBytes);
      setResult({ message, files: outputs });
      if (outputs.length === 1) {
        downloadBytes(outputs[0].bytes, outputs[0].name, outputs[0].mimeType);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verarbeitung fehlgeschlagen.');
    } finally {
      setStatusMsg(null);
      stopProcessing();
    }
  };

  const handleSignExecute = async (
    signaturePngBytes: Uint8Array,
    placement: { pageIndex: number; xPercent: number; yPercent: number; widthPercent: number }
  ) => {
    if (files.length === 0) return;
    setErrorMsg(null);
    setResult(null);
    const primary = files[0];
    startProcessing('Stempelt Unterschrift lokal ins PDF...', false);
    try {
      const signed = (await runPdfWorker({
        action: 'sign',
        pdfBytes: primary.bytes,
        signaturePngBytes,
        placement,
      })) as Uint8Array;
      const outName = `${stripExtension(primary.file.name)}_unterschrieben.pdf`;
      addProcessedBytes(primary.bytes.byteLength);
      setResult({
        message: 'Unterschrift dauerhaft lokal in das PDF eingebettet.',
        files: [{ name: outName, bytes: signed, mimeType: 'application/pdf' }],
      });
      downloadBytes(signed, outName, 'application/pdf');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Signatur-Export fehlgeschlagen.');
    } finally {
      stopProcessing();
    }
  };

  return (
    <section className="mx-auto max-w-[1200px] px-4 sm:px-6 py-6 space-y-6">
      <ToolHeader
        tool={tool}
        rightSlot={
          files.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setFiles([]);
                setResult(null);
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Neue Datei</span>
            </button>
          )
        }
      />

      {files.length === 0 ? (
        <FileDropZone
          accept={tool.acceptedExtensions.join(',')}
          multiple={tool.multipleFiles}
          label={`${tool.name}: Datei hierher ziehen oder auswählen`}
          subLabel={`Erlaubte Formate: ${tool.acceptedExtensions.join(', ')} · Verarbeitung zu 100 % lokal`}
          onFilesSelected={handleFilesSelected}
        />
      ) : (
        <div className="space-y-6">
          {/* Dateiliste */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <span className="font-display text-sm font-semibold text-slate-900">
                Ausgewählte Datei{files.length > 1 ? 'en' : ''} ({files.length})
              </span>
              {tool.multipleFiles && (
                <label className="cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100">
                  + Weitere hinzufügen
                  <input
                    type="file"
                    multiple
                    accept={tool.acceptedExtensions.join(',')}
                    className="hidden"
                    onChange={(e) => {
                      const list = Array.from(e.target.files || []);
                      if (list.length > 0) handleFilesSelected(list);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>

            <ul
              className="space-y-0.5"
              onDragOver={(e) => {
                if (dragIndex !== null) e.preventDefault();
              }}
              onDrop={(e) => {
                if (dragIndex === null || fileDropIndex === null) return;
                e.preventDefault();
                const targetIdx = dragIndex < fileDropIndex ? fileDropIndex - 1 : fileDropIndex;
                reorderFile(dragIndex, targetIdx);
                setDragIndex(null);
                setFileDropIndex(null);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setFileDropIndex(null);
                }
              }}
            >
              {files.map((item, idx) => {
                const canReorder = Boolean(tool.multipleFiles && files.length > 1);
                const showLineAbove =
                  canReorder &&
                  dragIndex !== null &&
                  fileDropIndex === idx &&
                  idx !== dragIndex &&
                  idx !== dragIndex + 1;
                const showLineBelow =
                  canReorder &&
                  idx === files.length - 1 &&
                  dragIndex !== null &&
                  fileDropIndex === files.length &&
                  files.length !== dragIndex &&
                  files.length !== dragIndex + 1;

                return (
                  <React.Fragment key={item.id}>
                    {showLineAbove && (
                      <li aria-hidden="true" className="relative py-1">
                        <div className="h-0.5 w-full rounded-full bg-blue-600 relative">
                          <span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-blue-600" />
                        </div>
                      </li>
                    )}
                    <li
                      draggable={canReorder}
                      onDragStart={(e) => {
                        if (!canReorder) return;
                        setDragIndex(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }}
                      onDragOver={(e) => {
                        if (!canReorder || dragIndex === null) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        const rect = e.currentTarget.getBoundingClientRect();
                        const insertAt = e.clientY < rect.top + rect.height / 2 ? idx : idx + 1;
                        if (fileDropIndex !== insertAt) setFileDropIndex(insertAt);
                      }}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setFileDropIndex(null);
                      }}
                      className={`flex items-center justify-between gap-3 border-b border-slate-100 last:border-b-0 py-2.5 px-2 text-sm transition-opacity ${
                        canReorder ? 'cursor-grab active:cursor-grabbing' : ''
                      } ${dragIndex === idx ? 'opacity-40' : ''}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {canReorder && (
                          <GripVertical
                            className="h-4 w-4 text-slate-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {tool.id === 'merge' ? (
                          <PdfThumbnail pdfBytes={item.bytes} altLabel={item.file.name} />
                        ) : (
                          <FileText className="h-4 w-4 text-blue-700 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <span className="block truncate font-medium text-slate-900">
                            {item.file.name}
                          </span>
                          <span className="block text-xs font-mono tabular-nums text-slate-500">
                            {formatBytes(item.bytes.byteLength)}
                            {item.pageCount ? ` · ${item.pageCount} S.` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {canReorder && (
                          <>
                            <button
                              type="button"
                              onClick={() => moveFile(idx, -1)}
                              disabled={idx === 0}
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                              title="Nach oben"
                            >
                              <ArrowUp className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveFile(idx, 1)}
                              disabled={idx === files.length - 1}
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                              title="Nach unten"
                            >
                              <ArrowDown className="h-4 w-4" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => removeFile(item.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          title="Entfernen"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                    {showLineBelow && (
                      <li aria-hidden="true" className="relative py-1">
                        <div className="h-0.5 w-full rounded-full bg-blue-600 relative">
                          <span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-blue-600" />
                        </div>
                      </li>
                    )}
                  </React.Fragment>
                );
              })}
            </ul>
            {tool.id === 'merge' && files.length > 1 && (
              <p className="mt-2 text-xs text-slate-500">
                Tipp: Ziehe die PDF-Einträge per Drag &amp; Drop (oder mit den Pfeilen) in die gewünschte Reihenfolge.
              </p>
            )}
          </div>

          {/* Werkzeug-spezifische Steuerung */}
          {tool.id === 'sign' ? (
            <SignToolPanel
              pdfBytes={files[0].bytes}
              pageCount={files[0].pageCount || 1}
              onExecuteSign={handleSignExecute}
              disabled={isProcessing}
            />
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5">
              {tool.id === 'split' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setSplitMode('range')}
                      className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${
                        splitMode === 'range'
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Bestimmte Seiten herausschneiden
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitMode('single-pages')}
                      className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${
                        splitMode === 'single-pages'
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Jede Seite einzeln speichern
                    </button>
                  </div>
                  {splitMode === 'range' && (
                    <div className="space-y-2 max-w-xl">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>
                          Seitenbereiche eingeben (z. B. <code className="font-mono">1-2, 4</code>)
                        </span>
                        {files[0]?.pageCount && (
                          <span className="font-mono text-slate-500">
                            Dokument: {files[0].pageCount} Seiten
                          </span>
                        )}
                      </div>

                      <div
                        className="space-y-2"
                        onDragOver={(e) => {
                          if (rangeDragIndex !== null) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          if (rangeDragIndex === null || rangeDropIndex === null) return;
                          e.preventDefault();
                          const targetIdx =
                            rangeDragIndex < rangeDropIndex ? rangeDropIndex - 1 : rangeDropIndex;
                          reorderSplitRange(rangeDragIndex, targetIdx);
                          setRangeDragIndex(null);
                          setRangeDropIndex(null);
                          setActiveRangeGripIdx(null);
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            setRangeDropIndex(null);
                          }
                        }}
                      >
                        {splitRanges.map((rangeItem, rIdx) => {
                          const rangeErr = getSplitRangeError(rangeItem.value);
                          const canReorderRange = splitRanges.length > 1;
                          const showRangeLineAbove =
                            canReorderRange &&
                            rangeDragIndex !== null &&
                            rangeDropIndex === rIdx &&
                            rIdx !== rangeDragIndex &&
                            rIdx !== rangeDragIndex + 1;
                          const showRangeLineBelow =
                            canReorderRange &&
                            rIdx === splitRanges.length - 1 &&
                            rangeDragIndex !== null &&
                            rangeDropIndex === splitRanges.length &&
                            splitRanges.length !== rangeDragIndex &&
                            splitRanges.length !== rangeDragIndex + 1;

                          return (
                            <React.Fragment key={rangeItem.id}>
                              {showRangeLineAbove && (
                                <div aria-hidden="true" className="relative py-0.5">
                                  <div className="h-0.5 w-full rounded-full bg-blue-600 relative">
                                    <span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-blue-600" />
                                  </div>
                                </div>
                              )}
                              <div
                                draggable={canReorderRange && activeRangeGripIdx === rIdx}
                                onDragStart={(e) => {
                                  if (!canReorderRange) return;
                                  setRangeDragIndex(rIdx);
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', String(rIdx));
                                }}
                                onDragOver={(e) => {
                                  if (!canReorderRange || rangeDragIndex === null) return;
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = 'move';
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const insertAt =
                                    e.clientY < rect.top + rect.height / 2 ? rIdx : rIdx + 1;
                                  if (rangeDropIndex !== insertAt) setRangeDropIndex(insertAt);
                                }}
                                onDragEnd={() => {
                                  setRangeDragIndex(null);
                                  setRangeDropIndex(null);
                                  setActiveRangeGripIdx(null);
                                }}
                                className={`rounded-xl p-1.5 transition-colors ${
                                  rangeErr ? 'bg-rose-50/90 ring-1 ring-rose-300' : ''
                                } ${rangeDragIndex === rIdx ? 'opacity-45' : ''}`}
                              >
                                <div className="flex items-center gap-2">
                                  {canReorderRange && (
                                    <button
                                      type="button"
                                      onPointerDown={() => setActiveRangeGripIdx(rIdx)}
                                      onMouseEnter={() => setActiveRangeGripIdx(rIdx)}
                                      onMouseLeave={() => {
                                        if (rangeDragIndex === null) setActiveRangeGripIdx(null);
                                      }}
                                      className="cursor-grab active:cursor-grabbing rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
                                      title="Bereich verschieben"
                                      aria-label={`Bereich ${rIdx + 1} verschieben`}
                                    >
                                      <GripVertical className="h-4 w-4" />
                                    </button>
                                  )}
                                  <span
                                    className={`w-20 shrink-0 text-xs font-medium ${
                                      rangeErr ? 'text-rose-700' : 'text-slate-600'
                                    }`}
                                  >
                                    Bereich {rIdx + 1}
                                  </span>
                                  <input
                                    type="text"
                                    value={rangeItem.value}
                                    aria-invalid={Boolean(rangeErr)}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setSplitRanges((prev) =>
                                        prev.map((item, idx) =>
                                          idx === rIdx ? { ...item, value: val } : item
                                        )
                                      );
                                    }}
                                    placeholder="z. B. 1-3, 5"
                                    className={`flex-1 rounded-xl border px-3.5 py-2 font-mono text-sm outline-none transition-colors ${
                                      rangeErr
                                        ? 'border-rose-500 bg-white text-rose-900 focus:border-rose-600 focus:ring-2 focus:ring-rose-200'
                                        : 'border-slate-300 bg-white text-slate-900 focus:border-blue-500'
                                    }`}
                                  />
                                  {splitRanges.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSplitRanges((prev) => prev.filter((_, i) => i !== rIdx))
                                      }
                                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-100 hover:text-rose-700"
                                      title="Bereich entfernen"
                                      aria-label={`Bereich ${rIdx + 1} entfernen`}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                                {rangeErr && (
                                  <p
                                    role="alert"
                                    className={`mt-1 text-xs font-medium text-rose-600 ${
                                      canReorderRange ? 'pl-28' : 'pl-22'
                                    }`}
                                  >
                                    {rangeErr}
                                  </p>
                                )}
                              </div>
                              {showRangeLineBelow && (
                                <div aria-hidden="true" className="relative py-0.5">
                                  <div className="h-0.5 w-full rounded-full bg-blue-600 relative">
                                    <span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-blue-600" />
                                  </div>
                                </div>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setSplitRanges((prev) => [
                            ...prev,
                            { id: crypto.randomUUID(), value: '' },
                          ])
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/50 hover:text-blue-800 transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Weiteren Seitenbereich hinzufügen</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {tool.id === 'rotate' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <span className="block text-sm font-medium text-slate-700 mb-2">
                      Drehwinkel wählen
                    </span>
                    <div className="flex gap-2">
                      {([90, 180, 270] as const).map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => setRotateDeg(deg)}
                          className={`flex-1 rounded-xl border px-3 py-2 text-sm font-medium ${
                            rotateDeg === deg
                              ? 'border-blue-600 bg-blue-50 text-blue-900'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {deg === 90 ? '90° rechts' : deg === 180 ? '180°' : '90° links'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="block text-sm">
                    <span className="font-medium text-slate-700">
                      Seiten (leer = alle Seiten)
                    </span>
                    <input
                      type="text"
                      value={rotateRange}
                      onChange={(e) => setRotateRange(e.target.value)}
                      placeholder="Alle Seiten oder z. B. 1, 3-4"
                      className="mt-2 w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-sm"
                    />
                  </label>
                </div>
              )}

              {tool.id === 'crop' && (
                <div className="grid gap-6 lg:grid-cols-2 items-start">
                  <div className="space-y-4">
                    <p className="text-sm text-slate-600">
                      Wähle in Millimetern, wie viel Rand über die{' '}
                      <LongHoverTooltip termKey="mediabox">MediaBox</LongHoverTooltip> abgeschnitten
                      werden soll:
                    </p>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      {(['top', 'bottom', 'left', 'right'] as const).map((side) => {
                        const labels = {
                          top: 'Oben (mm)',
                          bottom: 'Unten (mm)',
                          left: 'Links (mm)',
                          right: 'Rechts (mm)',
                        };
                        return (
                          <label key={side} className="block">
                            <span className="text-xs font-medium text-slate-700">
                              {labels[side]}
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={cropMm[side]}
                              onChange={(e) =>
                                setCropMm((prev) => ({
                                  ...prev,
                                  [side]: Math.max(0, Number(e.target.value)),
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono tabular-nums"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <CropPreviewBox
                    pdfBytes={files[0].bytes}
                    marginsMm={cropMm}
                    onChangeMarginsMm={setCropMm}
                  />
                </div>
              )}

              {tool.id === 'page-numbers' && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
                  <label className="block">
                    <span className="font-medium text-slate-700">Position</span>
                    <select
                      value={pageNumPos}
                      onChange={(e) =>
                        setPageNumPos(
                          e.target.value as 'bottom-center' | 'bottom-right' | 'top-center'
                        )
                      }
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="bottom-center">Unten mittig</option>
                      <option value="bottom-right">Unten rechts</option>
                      <option value="top-center">Oben mittig</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="font-medium text-slate-700">Format</span>
                    <select
                      value={pageNumFormat}
                      onChange={(e) => setPageNumFormat(e.target.value as 'number' | 'of')}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="of">Seite 1 von N</option>
                      <option value="number">Nur Zahl (1, 2, 3)</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="font-medium text-slate-700">Startnummer</span>
                    <input
                      type="number"
                      min={1}
                      value={pageNumStart}
                      onChange={(e) => setPageNumStart(Math.max(1, Number(e.target.value)))}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="font-medium text-slate-700">Schriftgröße (pt)</span>
                    <input
                      type="number"
                      min={8}
                      max={24}
                      value={pageNumSize}
                      onChange={(e) => setPageNumSize(Math.max(8, Number(e.target.value)))}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono tabular-nums"
                    />
                  </label>
                </div>
              )}

              {tool.id === 'compress' && (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600">
                    Die lokale <LongHoverTooltip termKey="compression">Komprimierung</LongHoverTooltip>{' '}
                    via <LongHoverTooltip termKey="wasm">Ghostscript-WASM</LongHoverTooltip> rechnet
                    Bilder herunter, während{' '}
                    <LongHoverTooltip termKey="vectorVsPixel">Vektortexte</LongHoverTooltip>{' '}
                    scharf bleiben:
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(
                      [
                        { id: 'printer', title: 'Leicht (Druck)', desc: '300 DPI · maximale Schärfe' },
                        { id: 'ebook', title: 'Ausgewogen (Standard)', desc: '150 DPI · optimal für Schule & Büro' },
                        { id: 'screen', title: 'Stark (E-Mail / Web)', desc: '72 DPI · kleinste Dateigröße' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCompressPreset(opt.id)}
                        className={`rounded-xl border p-3.5 text-left transition-colors ${
                          compressPreset === opt.id
                            ? 'border-blue-600 bg-blue-50 text-blue-950'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span className="block font-display text-sm font-semibold">
                          {opt.title}
                        </span>
                        <span className="block mt-1 text-xs text-slate-600">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {tool.id === 'jpg-to-pdf' && (
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setJpgToPdfMode('fit-a4')}
                    className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${
                      jpgToPdfMode === 'fit-a4'
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Sauber auf DIN A4 einpassen
                  </button>
                  <button
                    type="button"
                    onClick={() => setJpgToPdfMode('original')}
                    className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${
                      jpgToPdfMode === 'original'
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Original-Bildabmessungen behalten
                  </button>
                </div>
              )}

              {tool.id === 'pdf-to-jpg' && (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600">
                    Gewünschte <LongHoverTooltip termKey="dpi">DPI / Auflösung</LongHoverTooltip>{' '}
                    für das lokale Rendering:
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {([72, 150, 300] as const).map((dpi) => (
                      <button
                        key={dpi}
                        type="button"
                        onClick={() => setPdfToJpgDpi(dpi)}
                        className={`rounded-xl border px-4 py-2 text-sm font-medium font-mono tabular-nums ${
                          pdfToJpgDpi === dpi
                            ? 'border-blue-600 bg-blue-50 text-blue-900'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {dpi} DPI {dpi === 72 ? '(Web)' : dpi === 150 ? '(Standard)' : '(Druck)'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {tool.id === 'pdf-to-word' && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 leading-relaxed">
                  <strong>Transparenz-Hinweis:</strong> Der Text wird lokal über{' '}
                  <code>pdfjs-dist</code> ausgelesen und mit <code>docx</code> als Word-Datei
                  aufgebaut. Bei komplexen Mehrspalten-Layouts oder eingescannten Bildern ohne
                  Textschicht kann die Formatierung vereinfacht werden.
                </p>
              )}

              {(tool.id === 'word-to-pdf' || tool.id === 'excel-to-pdf') && (
                <p className="rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900 leading-relaxed">
                  Nutzt die echte Office-Engine <strong>LibreOffice-WASM (ZetaJS)</strong> mit{' '}
                  <LongHoverTooltip termKey="sharedArrayBuffer">SharedArrayBuffer</LongHoverTooltip>
                  . Beim allerersten Start wird das Engine-Paket einmalig in deinen{' '}
                  <LongHoverTooltip termKey="browserCache">Browser-Cache</LongHoverTooltip> geladen.
                </p>
              )}

              {(tool.id === 'protect' || tool.id === 'unlock') && (
                <div className="space-y-4 max-w-md">
                  <p className="text-sm text-slate-600">
                    {tool.id === 'protect' ? (
                      <>
                        Sichert dein Dokument lokal per{' '}
                        <LongHoverTooltip termKey="aes256">
                          AES-256-Verschlüsselung
                        </LongHoverTooltip>{' '}
                        mit QPDF-WASM.
                      </>
                    ) : (
                      'Entfernt den Passwortschutz dauerhaft, sofern du das gültige Passwort kennst.'
                    )}
                  </p>
                  <label className="block text-sm">
                    <span className="font-medium text-slate-700">
                      {tool.id === 'protect' ? 'Öffnungs-Passwort' : 'Aktuelles PDF-Passwort'}
                    </span>
                    <div className="relative mt-1.5">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Passwort eingeben..."
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 pr-10 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                        aria-label={showPassword ? 'Passwort verbergen' : 'Passwort anzeigen'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </label>

                  {tool.id === 'protect' && (
                    <label className="block text-sm">
                      <span className="font-medium text-slate-700">
                        Besitzer-Passwort (optional, für Druck-/Bearbeitungsrechte)
                      </span>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={ownerPassword}
                        onChange={(e) => setOwnerPassword(e.target.value)}
                        placeholder="Leer lassen = identisch zum Öffnungs-Passwort"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* Aktions-Button */}
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={runAction}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{statusMsg || 'Wird lokal verarbeitet...'}</span>
                    </>
                  ) : (
                    <span>{tool.name}</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Fehleranzeige */}
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
            >
              {errorMsg}
            </div>
          )}

          {/* Ergebnisanzeige & Download-Buttons */}
          {result && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-3">
              <div className="flex items-center gap-2 font-display text-base font-semibold text-emerald-900">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
                <span>{result.message}</span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {result.files.map((outFile, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => downloadBytes(outFile.bytes, outFile.name, outFile.mimeType)}
                    className="inline-flex items-center gap-2 rounded-xl bg-white border border-emerald-300 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors"
                  >
                    <Download className="h-4 w-4 text-emerald-700" />
                    <span>{outFile.name}</span>
                    <span className="font-mono tabular-nums text-emerald-700">
                      ({formatBytes(outFile.bytes.byteLength)})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {/* Dialog: Mehrere Seitenbereiche bei Split PDF speichern */}
          {splitChoiceOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
              onClick={() => setSplitChoiceOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Wie möchtest du die Bereiche speichern?
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Du hast {splitRanges.filter((r) => r.value.trim()).length} Seitenbereiche
                      angegeben. Wähle das gewünschte Exportformat:
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSplitChoiceOpen(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                    aria-label="Abbrechen"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => executeSplitMulti(true)}
                    className="w-full rounded-xl border-2 border-blue-600 bg-blue-50/70 p-4 text-left hover:bg-blue-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 font-display text-sm font-semibold text-blue-950">
                      <FileText className="h-4 w-4 text-blue-700" />
                      <span>Alle Bereiche in einer PDF-Datei speichern</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                      Fügt alle ausgewählten Seitenbereiche in genau dieser Reihenfolge zu einem
                      einzigen PDF zusammen.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => executeSplitMulti(false)}
                    className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
                      <Archive className="h-4 w-4 text-slate-700" />
                      <span>Separate PDF-Dateien (in einer ZIP-Datei)</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Erstellt für jeden Bereich eine eigene PDF-Datei und verpackt alle zusammen
                      in ein ZIP-Archiv.
                    </p>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
