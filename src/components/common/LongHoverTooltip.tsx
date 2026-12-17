import React, { useEffect, useId, useRef, useState } from 'react';
import { GLOSSARY } from '../../data/glossary';

interface LongHoverTooltipProps {
  termKey: keyof typeof GLOSSARY | string;
  children?: React.ReactNode;
  delayMs?: number;
}

/**
 * Schülerfreundlicher Lang-Hover-Tooltip:
 * - Öffnet erst nach ruhigem Verweilen (~700 ms), damit normales Arbeiten nicht gestört wird.
 * - Tastaturnutzer erhalten die Erklärung sofort bei Fokus (`onFocus`).
 * - Touch-Geräte öffnen den Tooltip über kurzes Antippen (`onClick`).
 */
export const LongHoverTooltip: React.FC<LongHoverTooltipProps> = ({
  termKey,
  children,
  delayMs = 700,
}) => {
  const entry = GLOSSARY[termKey];
  const [open, setOpen] = useState(false);
  const [positionAbove, setPositionAbove] = useState(true);
  const timerRef = useRef<number | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const tooltipId = useId();

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!entry) {
    return <span>{children ?? termKey}</span>;
  }

  const updatePlacement = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setPositionAbove(rect.top > 180);
  };

  const handleMouseEnter = () => {
    updatePlacement();
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setOpen(true);
    }, delayMs);
  };

  const handleMouseLeave = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setOpen(false);
  };

  const handleFocus = () => {
    updatePlacement();
    setOpen(true);
  };

  const handleBlur = () => {
    setOpen(false);
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    updatePlacement();
    setOpen((prev) => !prev);
  };

  return (
    <span className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={handleClick}
        className="inline cursor-help border-b border-dotted border-slate-500 text-inherit hover:border-blue-600 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-xs transition-colors"
      >
        {children ?? entry.term}
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`fixed sm:absolute left-1/2 -translate-x-1/2 z-50 w-72 sm:w-80 rounded-xl border border-slate-200 bg-slate-900 p-3.5 text-left text-xs text-slate-100 shadow-xl pointer-events-none ${
            positionAbove ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          <span className="block font-display text-sm font-semibold text-white">
            {entry.shortTitle}
          </span>
          <span className="mt-1.5 block leading-relaxed text-slate-200">
            {entry.explanation}
          </span>
          {entry.example && (
            <span className="mt-2 block border-t border-slate-700 pt-1.5 text-[11px] text-slate-300">
              Beispiel: {entry.example}
            </span>
          )}
        </span>
      )}
    </span>
  );
};
