import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ActiveViewId, EngineType, ToolId } from '../types/tools';

export const WASM_CACHE_NAME = 'lokalpdf-wasm-cache-v1';
const PULSE_STORAGE_KEY = 'lokalpdf_attention_pulse_count';

interface CachedEngineInfo {
  id: 'qpdf-wasm' | 'ghostscript-wasm' | 'zetajs-wasm';
  label: string;
  sizeBytes: number;
}

interface PrivacyEngineContextValue {
  activeToolId: ActiveViewId;
  setActiveToolId: (id: ActiveViewId) => void;
  processedBytesTotal: number;
  addProcessedBytes: (bytes: number) => void;
  activeEngine: EngineType;
  setActiveEngine: (engine: EngineType) => void;
  cachedEngines: CachedEngineInfo[];
  refreshCachedEngines: () => Promise<void>;
  clearEngineCache: () => Promise<void>;
  isProcessing: boolean;
  processingLabel: string;
  startProcessing: (label: string, isWasmDownload?: boolean) => void;
  stopProcessing: () => void;
  attentionGlowActive: boolean;
  attentionBubbleVisible: boolean;
  dismissAttentionBubble: () => void;
  privacyModalOpen: boolean;
  setPrivacyModalOpen: (open: boolean) => void;
  underTheHoodToolId: ToolId | null;
  setUnderTheHoodToolId: (id: ToolId | null) => void;
}

const PrivacyEngineContext = createContext<PrivacyEngineContextValue | null>(null);

export const PrivacyEngineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeToolId, setActiveToolId] = useState<ActiveViewId>('home');
  const [processedBytesTotal, setProcessedBytesTotal] = useState<number>(0);
  const [activeEngine, setActiveEngine] = useState<EngineType>('pdf-lib');
  const [cachedEngines, setCachedEngines] = useState<CachedEngineInfo[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');
  const [attentionGlowActive, setAttentionGlowActive] = useState(false);
  const [attentionBubbleVisible, setAttentionBubbleVisible] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [underTheHoodToolId, setUnderTheHoodToolId] = useState<ToolId | null>(null);

  const waitTimerRef = useRef<number | null>(null);

  const refreshCachedEngines = useCallback(async () => {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open(WASM_CACHE_NAME);
      const keys = await cache.keys();
      const found: CachedEngineInfo[] = [];

      for (const req of keys) {
        const res = await cache.match(req);
        const len = Number(res?.headers.get('content-length') || '0');
        if (req.url.includes('qpdf')) {
          found.push({ id: 'qpdf-wasm', label: 'QPDF-WASM', sizeBytes: len || 1_334_286 });
        } else if (req.url.includes('gs.wasm')) {
          found.push({ id: 'ghostscript-wasm', label: 'Ghostscript-WASM', sizeBytes: len || 16_177_271 });
        } else if (req.url.includes('soffice')) {
          found.push({ id: 'zetajs-wasm', label: 'LibreOffice-WASM (ZetaJS)', sizeBytes: len || 90_000_000 });
        }
      }
      // Deduplizieren nach Engine-ID
      const unique = Array.from(new Map(found.map((e) => [e.id, e])).values());
      setCachedEngines(unique);
    } catch {
      // Cache API nicht verfügbar
    }
  }, []);

  useEffect(() => {
    refreshCachedEngines();
  }, [refreshCachedEngines]);

  const clearEngineCache = useCallback(async () => {
    if (typeof caches !== 'undefined') {
      await caches.delete(WASM_CACHE_NAME);
    }
    setCachedEngines([]);
  }, []);

  const addProcessedBytes = useCallback((bytes: number) => {
    if (bytes > 0) {
      setProcessedBytesTotal((prev) => prev + bytes);
    }
  }, []);

  const triggerAttentionImpulse = useCallback(() => {
    try {
      const count = Number(sessionStorage.getItem(PULSE_STORAGE_KEY) || '0');
      if (count >= 2) {
        return; // Frequenzbegrenzung: maximal 2x pro Sitzung
      }
      sessionStorage.setItem(PULSE_STORAGE_KEY, String(count + 1));
    } catch {
      // sessionStorage Fallback
    }

    setAttentionGlowActive(true);
    setAttentionBubbleVisible(true);
    window.setTimeout(() => {
      setAttentionGlowActive(false);
    }, 3000);
  }, []);

  const startProcessing = useCallback(
    (label: string, isWasmDownload = false) => {
      setIsProcessing(true);
      setProcessingLabel(label);

      if (waitTimerRef.current) {
        window.clearTimeout(waitTimerRef.current);
      }

      if (isWasmDownload) {
        triggerAttentionImpulse();
      } else {
        waitTimerRef.current = window.setTimeout(() => {
          triggerAttentionImpulse();
        }, 1050);
      }
    },
    [triggerAttentionImpulse]
  );

  const stopProcessing = useCallback(() => {
    setIsProcessing(false);
    setProcessingLabel('');
    if (waitTimerRef.current) {
      window.clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
    refreshCachedEngines();
  }, [refreshCachedEngines]);

  const dismissAttentionBubble = useCallback(() => {
    setAttentionBubbleVisible(false);
  }, []);

  return (
    <PrivacyEngineContext.Provider
      value={{
        activeToolId,
        setActiveToolId,
        processedBytesTotal,
        addProcessedBytes,
        activeEngine,
        setActiveEngine,
        cachedEngines,
        refreshCachedEngines,
        clearEngineCache,
        isProcessing,
        processingLabel,
        startProcessing,
        stopProcessing,
        attentionGlowActive,
        attentionBubbleVisible,
        dismissAttentionBubble,
        privacyModalOpen,
        setPrivacyModalOpen,
        underTheHoodToolId,
        setUnderTheHoodToolId,
      }}
    >
      {children}
    </PrivacyEngineContext.Provider>
  );
};

export function usePrivacyEngine() {
  const ctx = useContext(PrivacyEngineContext);
  if (!ctx) throw new Error('usePrivacyEngine must be used inside PrivacyEngineProvider');
  return ctx;
}
