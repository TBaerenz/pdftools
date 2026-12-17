import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Upload, Check } from 'lucide-react';
import { loadPdfDocument, renderPageToCanvas } from '../../utils/pdfJsHelper';

interface SignToolPanelProps {
  pdfBytes: Uint8Array;
  pageCount: number;
  onExecuteSign: (
    signaturePngBytes: Uint8Array,
    placement: { pageIndex: number; xPercent: number; yPercent: number; widthPercent: number }
  ) => void;
  disabled: boolean;
}

export const SignToolPanel: React.FC<SignToolPanelProps> = ({
  pdfBytes,
  pageCount,
  onExecuteSign,
  disabled,
}) => {
  const [mode, setMode] = useState<'draw' | 'upload'>('draw');
  const [penColor, setPenColor] = useState('#0f172a');
  const [penWidth, setPenWidth] = useState(3);
  const [hasDrawing, setHasDrawing] = useState(false);

  const [uploadedImg, setUploadedImg] = useState<HTMLImageElement | null>(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [bgThreshold, setBgThreshold] = useState(215);

  const [pageIndex, setPageIndex] = useState(0);
  const [xPercent, setXPercent] = useState(0.55);
  const [yPercent, setYPercent] = useState(0.76);
  const [widthPercent, setWidthPercent] = useState(0.28);

  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const processedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  // PDF-Seite rendern für Klick-Platzierung
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!previewCanvasRef.current) return;
      const doc = await loadPdfDocument(pdfBytes);
      if (cancelled) return;
      await renderPageToCanvas(doc, pageIndex + 1, previewCanvasRef.current, 1.05);
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, pageIndex]);

  // Hochgeladene Unterschrift mit optionaler Freistellung auf Canvas verarbeiten
  useEffect(() => {
    if (mode !== 'upload' || !uploadedImg || !processedCanvasRef.current) return;
    const canvas = processedCanvasRef.current;
    const maxW = 520;
    const scale = Math.min(1, maxW / uploadedImg.width);
    canvas.width = Math.max(1, Math.round(uploadedImg.width * scale));
    canvas.height = Math.max(1, Math.round(uploadedImg.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(uploadedImg, 0, 0, canvas.width, canvas.height);

    if (removeBg) {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luminance >= bgThreshold) {
          data[i + 3] = 0;
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }
  }, [mode, uploadedImg, removeBg, bgThreshold]);

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pos = getPointerPos(e);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = penWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    drawingRef.current = true;
    setHasDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !sigCanvasRef.current) return;
    const ctx = sigCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const pos = getPointerPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearDrawing = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawing(false);
  };

  const handleUploadImage = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUploadedImg(img);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = (e.clientX - rect.left) / rect.width;
    const clickY = (e.clientY - rect.top) / rect.height;
    setXPercent(Math.max(0, Math.min(1 - widthPercent, clickX - widthPercent / 2)));
    setYPercent(Math.max(0, Math.min(0.92, clickY - 0.04)));
  };

  const handleApply = async () => {
    const sourceCanvas = mode === 'draw' ? sigCanvasRef.current : processedCanvasRef.current;
    if (!sourceCanvas) return;

    const blob = await new Promise<Blob | null>((resolve) =>
      sourceCanvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!blob) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    onExecuteSign(bytes, { pageIndex, xPercent, yPercent, widthPercent });
  };

  const readyToSign = mode === 'draw' ? hasDrawing : !!uploadedImg;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Linke Seite: Unterschrift erstellen oder hochladen */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode('draw')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'draw' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            <span>Unterschrift zeichnen</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'upload' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Bild hochladen</span>
          </button>
        </div>

        {mode === 'draw' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-600">Stiftfarbe:</span>
                {['#0f172a', '#1d4ed8', '#047857'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setPenColor(c)}
                    className={`h-6 w-6 rounded-full border-2 ${
                      penColor === c ? 'border-blue-600 scale-110' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Stiftfarbe ${c}`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label className="text-slate-600" htmlFor="pen-width">
                  Dicke:
                </label>
                <input
                  id="pen-width"
                  type="range"
                  min={2}
                  max={7}
                  value={penWidth}
                  onChange={(e) => setPenWidth(Number(e.target.value))}
                  className="w-20"
                />
                <button
                  type="button"
                  onClick={clearDrawing}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-50"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span>Leeren</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-300 bg-[linear-gradient(45deg,#f8fafc_25%,transparent_25%),linear-gradient(-45deg,#f8fafc_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f8fafc_75%),linear-gradient(-45deg,transparent_75%,#f8fafc_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0]">
              <canvas
                ref={sigCanvasRef}
                width={520}
                height={180}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-44 touch-none cursor-crosshair rounded-xl"
              />
            </div>
            <p className="text-xs text-slate-500">
              Unterschreibe direkt mit Maus, Trackpad oder Finger – der Hintergrund bleibt transparent.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center cursor-pointer hover:border-blue-500">
              <span className="text-xs font-medium text-slate-800">
                Signatur-Bild auswählen (PNG oder abfotografiertes Papier-JPG)
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadImage(file);
                }}
              />
            </label>

            {uploadedImg && (
              <div className="space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={removeBg}
                    onChange={(e) => setRemoveBg(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Hellen Papier-Hintergrund automatisch transparent freistellen</span>
                </label>

                {removeBg && (
                  <div className="flex items-center gap-3 text-xs text-slate-600">
                    <span>Schwellwert:</span>
                    <input
                      type="range"
                      min={150}
                      max={250}
                      value={bgThreshold}
                      onChange={(e) => setBgThreshold(Number(e.target.value))}
                      className="flex-1"
                    />
                    <span className="font-mono tabular-nums w-8">{bgThreshold}</span>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-slate-100 p-3 flex justify-center">
                  <canvas ref={processedCanvasRef} className="max-h-36 w-auto" />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Positionierungs-Steuerung */}
        <div className="border-t border-slate-200 pt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="text-slate-600">Zielseite</span>
              <select
                value={pageIndex}
                onChange={(e) => setPageIndex(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              >
                {Array.from({ length: pageCount }, (_, i) => (
                  <option key={i} value={i}>
                    Seite {i + 1} von {pageCount}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-slate-600">
                Größe ({Math.round(widthPercent * 100)} % Breite)
              </span>
              <input
                type="range"
                min={0.12}
                max={0.55}
                step={0.02}
                value={widthPercent}
                onChange={(e) => setWidthPercent(Number(e.target.value))}
                className="mt-2.5 w-full"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={!readyToSign || disabled}
            onClick={handleApply}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
          >
            <Check className="h-4 w-4" />
            <span>Unterschrift einfügen & PDF herunterladen</span>
          </button>
        </div>
      </div>

      {/* Rechte Seite: Klickbare Seiten-Vorschau */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <p className="text-xs font-medium text-slate-700 mb-3">
          Klicke direkt auf die Seite, um die Position der Unterschrift festzulegen:
        </p>
        <div className="flex justify-center overflow-auto max-h-[540px] rounded-xl bg-slate-100 p-4">
          <div
            onClick={handlePreviewClick}
            className="relative inline-block shadow-md cursor-crosshair select-none"
          >
            <canvas ref={previewCanvasRef} className="block rounded bg-white" />
            <div
              className="pointer-events-none absolute border-2 border-blue-600 bg-blue-600/15 rounded flex items-center justify-center text-[11px] font-medium text-blue-900"
              style={{
                left: `${xPercent * 100}%`,
                top: `${yPercent * 100}%`,
                width: `${widthPercent * 100}%`,
                height: '9%',
              }}
            >
              Unterschrift
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
