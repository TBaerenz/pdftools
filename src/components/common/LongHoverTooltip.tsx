import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
 * - Wird per Portal direkt im `document.body` (`position: fixed`) gerendert,
 *   damit er über Modals hinausragen darf und niemals abgeschnitten wird.
 */
export const LongHoverTooltip: React.FC<LongHoverTooltipProps> = ({
  termKey,
  children,
  delayMs = 700,
}) => {
  const entry = GLOSSARY[termKey];
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: -9999, left: -9999 });
  const timerRef = useRef<number | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const tooltipRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !tooltipRef.current) return;

    const updatePosition = () => {
      if (!triggerRef.current || !tooltipRef.current) return;
      const triggerRect = triggerRef.current.getBoundingClientRect();
      const tipRect = tooltipRef.current.getBoundingClientRect();
      const margin = 12;

      // Horizontal zentriert am Begriff, aber sicher innerhalb des Viewports
      const idealLeft = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
      const left = Math.max(
        margin,
        Math.min(window.innerWidth - tipRect.width - margin, idealLeft)
      );

      // Bevorzugt oberhalb; falls oben zu wenig Platz ist, unterhalb anzeigen
      const spaceAbove = triggerRect.top - margin;
      const spaceBelow = window.innerHeight - triggerRect.bottom - margin;
      let top: number;
      if (spaceAbove >= tipRect.height + 8 || spaceAbove >= spaceBelow) {
        top = Math.max(margin, triggerRect.top - tipRect.height - 8);
      } else {
        top = Math.min(window.innerHeight - tipRect.height - margin, triggerRect.bottom + 8);
      }

      setCoords({ top, left });
    };

    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open]);

  if (!entry) {
    return <span>{children ?? termKey}</span>;
  }

  const handleMouseEnter = () => {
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
    setOpen(true);
  };

  const handleBlur = () => {
    setOpen(false);
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen((prev) => !prev);
  };

  const tooltipNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <span
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
            className="fixed z-[100] w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-slate-700 bg-slate-900 p-3.5 text-left text-xs text-slate-100 shadow-2xl pointer-events-none"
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
          </span>,
          document.body
        )
      : null;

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
      {tooltipNode}
    </span>
  );
};
