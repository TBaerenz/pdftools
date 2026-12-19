import type { PdfNotesReaderTheme, PdfNotesSemanticColorId } from '../../types/tools';

export interface SemanticColorPreset {
  id: PdfNotesSemanticColorId;
  defaultLabel: string;
  swatchHex: string;
  overlayRgba: string;
  darkOverlayRgba: string;
  borderRgba: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  chipActiveClass: string;
}

export const SEMANTIC_COLOR_PRESETS: SemanticColorPreset[] = [
  {
    id: 'yellow',
    defaultLabel: 'Kernaussage',
    swatchHex: '#eab308',
    overlayRgba: 'rgba(250, 204, 21, 0.36)',
    darkOverlayRgba: 'rgba(250, 204, 21, 0.28)',
    borderRgba: 'rgba(202, 138, 4, 0.7)',
    bgClass: 'bg-amber-100',
    borderClass: 'border-amber-300',
    textClass: 'text-amber-900',
    chipActiveClass: 'bg-amber-100 border-amber-400 text-amber-950',
  },
  {
    id: 'blue',
    defaultLabel: 'Definition / Begriff',
    swatchHex: '#2563eb',
    overlayRgba: 'rgba(59, 130, 246, 0.28)',
    darkOverlayRgba: 'rgba(96, 165, 250, 0.28)',
    borderRgba: 'rgba(37, 99, 235, 0.7)',
    bgClass: 'bg-blue-100',
    borderClass: 'border-blue-300',
    textClass: 'text-blue-900',
    chipActiveClass: 'bg-blue-100 border-blue-400 text-blue-950',
  },
  {
    id: 'green',
    defaultLabel: 'Methodik / Quelle',
    swatchHex: '#059669',
    overlayRgba: 'rgba(16, 185, 129, 0.28)',
    darkOverlayRgba: 'rgba(52, 211, 153, 0.26)',
    borderRgba: 'rgba(5, 150, 105, 0.7)',
    bgClass: 'bg-emerald-100',
    borderClass: 'border-emerald-300',
    textClass: 'text-emerald-900',
    chipActiveClass: 'bg-emerald-100 border-emerald-400 text-emerald-950',
  },
  {
    id: 'red',
    defaultLabel: 'Kritik / Widerspruch',
    swatchHex: '#dc2626',
    overlayRgba: 'rgba(239, 68, 68, 0.26)',
    darkOverlayRgba: 'rgba(248, 113, 113, 0.28)',
    borderRgba: 'rgba(220, 38, 38, 0.7)',
    bgClass: 'bg-rose-100',
    borderClass: 'border-rose-300',
    textClass: 'text-rose-900',
    chipActiveClass: 'bg-rose-100 border-rose-400 text-rose-950',
  },
  {
    id: 'purple',
    defaultLabel: 'Eigener Gedanke',
    swatchHex: '#7c3aed',
    overlayRgba: 'rgba(139, 92, 246, 0.28)',
    darkOverlayRgba: 'rgba(167, 139, 250, 0.28)',
    borderRgba: 'rgba(124, 58, 237, 0.7)',
    bgClass: 'bg-violet-100',
    borderClass: 'border-violet-300',
    textClass: 'text-violet-900',
    chipActiveClass: 'bg-violet-100 border-violet-400 text-violet-950',
  },
];

export function getSemanticColorPreset(id: PdfNotesSemanticColorId): SemanticColorPreset {
  return SEMANTIC_COLOR_PRESETS.find((p) => p.id === id) || SEMANTIC_COLOR_PRESETS[0];
}

export const READER_THEMES: Record<
  PdfNotesReaderTheme,
  {
    label: string;
    containerBg: string;
    pageFrameClass: string;
    canvasFilter: string;
    pageBadgeClass: string;
  }
> = {
  light: {
    label: 'Hell',
    containerBg: 'bg-slate-100',
    pageFrameClass: 'bg-white border-slate-200/90 shadow-sm',
    canvasFilter: 'none',
    pageBadgeClass: 'bg-white/90 text-slate-500 border-slate-200',
  },
  sepia: {
    label: 'Sepia',
    containerBg: 'bg-[#ebe3d2]',
    pageFrameClass: 'bg-[#faf4e8] border-[#d6c9ae] shadow-sm',
    canvasFilter: 'sepia(0.28) brightness(0.97) contrast(0.96)',
    pageBadgeClass: 'bg-[#f6efe0]/95 text-[#6b5d44] border-[#d6c9ae]',
  },
  dark: {
    label: 'Dunkel',
    containerBg: 'bg-slate-900',
    pageFrameClass: 'bg-slate-950 border-slate-700 shadow-lg',
    canvasFilter: 'invert(0.9) hue-rotate(180deg) brightness(0.96) contrast(0.94)',
    pageBadgeClass: 'bg-slate-800/95 text-slate-300 border-slate-600',
  },
};
