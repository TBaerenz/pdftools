import { describe, expect, it } from 'vitest';
import { normalizeSelectionRects, parseTagInput } from './selectionUtils';

describe('PDF Notes selectionUtils', () => {
  it('bereinigt und dedupliziert #Tags korrekt', () => {
    expect(parseTagInput('#methodik Theorie, #kritik; #methodik  ')).toEqual([
      'methodik',
      'Theorie',
      'kritik',
    ]);
    expect(parseTagInput('   #   ')).toEqual([]);
  });

  it('verschmilzt ClientRects derselben Zeile, trennt aber verschiedene Spalten sauber', () => {
    const mockPage = {
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        width: 1000,
        height: 1000,
        right: 1000,
        bottom: 1000,
      }),
    } as unknown as HTMLElement;

    const mockRange = {
      getClientRects: () => [
        // Linke Spalte Zeile 1 (zwei benachbarte Spans -> verschmelzen)
        { left: 50, top: 100, right: 150, bottom: 120, width: 100, height: 20 },
        { left: 155, top: 100, right: 260, bottom: 120, width: 105, height: 20 },
        // Rechte Spalte auf gleicher Höhe (große Lücke -> getrennt lassen!)
        { left: 550, top: 100, right: 700, bottom: 120, width: 150, height: 20 },
        // Linke Spalte Zeile 2
        { left: 50, top: 130, right: 240, bottom: 150, width: 190, height: 20 },
      ],
    } as unknown as Range;

    const rects = normalizeSelectionRects(mockRange, mockPage);
    expect(rects).toHaveLength(3);
    // Erste verschmolzene Box in linker Spalte
    expect(rects[0].xPercent).toBeCloseTo(0.05, 4);
    expect(rects[0].widthPercent).toBeCloseTo(0.21, 4);
    // Rechte Spalte separat
    expect(rects[1].xPercent).toBeCloseTo(0.55, 4);
    // Zweite Zeile separat
    expect(rects[2].yPercent).toBeCloseTo(0.13, 4);
  });
});
