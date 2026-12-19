import { openDB, type DBSchema } from 'idb';
import type { PdfNotesProjectData } from '../types/tools';

interface LokalPdfNotesDb extends DBSchema {
  notesProjects: {
    key: string;
    value: PdfNotesProjectData;
    indexes: { 'by-updated': number };
  };
}

const NOTES_DB_NAME = 'lokalpdf-notes-db';
const NOTES_DB_VERSION = 1;

async function getNotesDb() {
  return openDB<LokalPdfNotesDb>(NOTES_DB_NAME, NOTES_DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('notesProjects')) {
        const store = db.createObjectStore('notesProjects', { keyPath: 'id' });
        store.createIndex('by-updated', 'updatedAt');
      }
    },
  });
}

export async function saveNotesProjectToIndexedDb(project: PdfNotesProjectData): Promise<void> {
  const db = await getNotesDb();
  await db.put('notesProjects', project);
}

export async function listNotesProjectsFromIndexedDb(): Promise<PdfNotesProjectData[]> {
  const db = await getNotesDb();
  const all = await db.getAllFromIndex('notesProjects', 'by-updated');
  return all.reverse();
}

export async function deleteNotesProjectFromIndexedDb(id: string): Promise<void> {
  const db = await getNotesDb();
  await db.delete('notesProjects', id);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function serializeNotesProjectToJsonBlob(project: PdfNotesProjectData): Blob {
  const payload = {
    version: 1,
    projectKind: 'pdf-notes',
    id: project.id,
    name: project.name,
    updatedAt: project.updatedAt,
    pdfFileName: project.pdfFileName,
    pdfBase64: arrayBufferToBase64(project.pdfBytes),
    metadata: project.metadata,
    notesMode: project.notesMode,
    readerTheme: project.readerTheme,
    documentHtml: project.documentHtml,
    pageNotesHtml: project.pageNotesHtml,
    highlights: project.highlights,
    snapshots: project.snapshots,
    arrows: project.arrows,
    ...(project.customColorLabels ? { customColorLabels: project.customColorLabels } : {}),
    ...(typeof project.lastPageIndex === 'number' ? { lastPageIndex: project.lastPageIndex } : {}),
  };

  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export async function parseNotesProjectFromJsonFile(file: File): Promise<PdfNotesProjectData> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (
    !parsed ||
    parsed.version !== 1 ||
    typeof parsed.pdfBase64 !== 'string' ||
    (parsed.projectKind && parsed.projectKind !== 'pdf-notes')
  ) {
    throw new Error('Ungültige PDF-Notes-Projektdatei (.lokalpdf-notes.json).');
  }

  return {
    version: 1,
    projectKind: 'pdf-notes',
    id: typeof parsed.id === 'string' && parsed.id ? parsed.id : crypto.randomUUID(),
    name: typeof parsed.name === 'string' && parsed.name ? parsed.name : file.name,
    updatedAt: Date.now(),
    pdfFileName: typeof parsed.pdfFileName === 'string' ? parsed.pdfFileName : 'Dokument.pdf',
    pdfBytes: base64ToArrayBuffer(parsed.pdfBase64),
    metadata: {
      title: typeof parsed.metadata?.title === 'string' ? parsed.metadata.title : '',
      authors: typeof parsed.metadata?.authors === 'string' ? parsed.metadata.authors : '',
      year: typeof parsed.metadata?.year === 'string' ? parsed.metadata.year : '',
      doiOrSource: typeof parsed.metadata?.doiOrSource === 'string' ? parsed.metadata.doiOrSource : '',
      publisherOrJournal:
        typeof parsed.metadata?.publisherOrJournal === 'string'
          ? parsed.metadata.publisherOrJournal
          : '',
    },
    notesMode: parsed.notesMode === 'page-sync' ? 'page-sync' : 'document',
    readerTheme:
      parsed.readerTheme === 'sepia' || parsed.readerTheme === 'dark' ? parsed.readerTheme : 'light',
    documentHtml: typeof parsed.documentHtml === 'string' ? parsed.documentHtml : '',
    pageNotesHtml: Array.isArray(parsed.pageNotesHtml)
      ? parsed.pageNotesHtml.map((x: unknown) => (typeof x === 'string' ? x : ''))
      : [],
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
    snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots : [],
    arrows: Array.isArray(parsed.arrows) ? parsed.arrows : [],
    customColorLabels:
      parsed.customColorLabels && typeof parsed.customColorLabels === 'object'
        ? parsed.customColorLabels
        : undefined,
    lastPageIndex:
      typeof parsed.lastPageIndex === 'number' && Number.isFinite(parsed.lastPageIndex)
        ? parsed.lastPageIndex
        : 0,
  };
}
