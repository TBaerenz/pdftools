import { describe, expect, it } from 'vitest';
import { TOOLS_CATALOG, TOOL_CATEGORIES_META } from './toolsCatalog';
import { GLOSSARY } from './glossary';

describe('Werkzeugkatalog & Glossar', () => {
  it('enthält exakt alle 16 spezifizierten Werkzeuge', () => {
    expect(TOOLS_CATALOG).toHaveLength(16);
    const ids = new Set(TOOLS_CATALOG.map((t) => t.id));
    expect(ids.size).toBe(16);
  });

  it('heftet exakt 4 Werkzeuge direkt an (Teilen, Zusammenfügen, Bearbeiten, PDF Notes)', () => {
    const pinned = TOOLS_CATALOG.filter((t) => t.pinned).map((t) => t.id);
    expect(pinned).toEqual(['split', 'merge', 'edit', 'notes']);
  });

  it('ordnet die restlichen 12 Werkzeuge sauber in die 3 Kategorien ein', () => {
    expect(TOOL_CATEGORIES_META['pages-size'].tools).toHaveLength(4);
    expect(TOOL_CATEGORIES_META['convert'].tools).toHaveLength(5);
    expect(TOOL_CATEGORIES_META['security'].tools).toHaveLength(3);
  });

  it('referenziert in jedem Unter-der-Haube-Eintrag nur gültige Glossarbegriffe', () => {
    for (const tool of TOOLS_CATALOG) {
      expect(tool.underTheHood.howItWorks.length).toBeGreaterThan(20);
      for (const termKey of tool.underTheHood.glossaryTerms) {
        expect(GLOSSARY[termKey]).toBeDefined();
      }
    }
  });
});
