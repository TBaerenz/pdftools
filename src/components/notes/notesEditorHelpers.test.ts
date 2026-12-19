import { describe, expect, it } from 'vitest';
import {
  ensureHtmlContent,
  extractHashtagsFromHtml,
  extractLinkedHighlightIdsFromHtml,
} from './notesEditorHelpers';

describe('PDF Notes notesEditorHelpers', () => {
  it('konvertiert reinen Klartext aus Phase 1/2 sauber in TipTap-HTML und lässt HTML unverändert', () => {
    expect(ensureHtmlContent('')).toBe('');
    expect(ensureHtmlContent('<h1>Kapitel 1</h1><p>Text</p>')).toBe(
      '<h1>Kapitel 1</h1><p>Text</p>'
    );
    expect(ensureHtmlContent('> Ein Zitat\n\nEigene Notiz')).toBe(
      '<blockquote><p>Ein Zitat</p></blockquote><p>Eigene Notiz</p>'
    );
  });

  it('extrahiert eindeutige #Tags aus HTML', () => {
    const html =
      '<p>Hier geht es um #Methodik und (#Theorie). Nochmal #Methodik! <a href="#skip">Link</a></p>';
    expect(extractHashtagsFromHtml(html)).toEqual(['Methodik', 'Theorie']);
  });

  it('liest verlinkte highlightIds aus Deep-Link-Pills aus', () => {
    const html =
      '<p>Zitat <span data-deep-link="true" data-page-index="2" data-highlight-id="hl_abc">[S. 3]</span> und <span data-deep-link="true" data-highlight-id="hl_xyz">[S. 9]</span></p>';
    const ids = extractLinkedHighlightIdsFromHtml(html);
    expect(ids.has('hl_abc')).toBe(true);
    expect(ids.has('hl_xyz')).toBe(true);
    expect(ids.size).toBe(2);
  });
});
