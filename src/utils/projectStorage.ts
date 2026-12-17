import { openDB, type DBSchema } from 'idb';
import type { EditorProjectData } from '../types/tools';

interface LokalPdfDb extends DBSchema {
  projects: {
    key: string;
    value: EditorProjectData;
    indexes: { 'by-updated': number };
  };
}

const DB_NAME = 'lokalpdf-projects-db';
const DB_VERSION = 1;

async function getDb() {
  return openDB<LokalPdfDb>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('projects')) {
        const store = db.createObjectStore('projects', { keyPath: 'id' });
        store.createIndex('by-updated', 'updatedAt');
      }
    },
  });
}

export async function saveProjectToIndexedDb(project: EditorProjectData): Promise<void> {
  const db = await getDb();
  await db.put('projects', project);
}

export async function listProjectsFromIndexedDb(): Promise<EditorProjectData[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex('projects', 'by-updated');
  return all.reverse();
}

export async function loadProjectFromIndexedDb(id: string): Promise<EditorProjectData | undefined> {
  const db = await getDb();
  return db.get('projects', id);
}

export async function deleteProjectFromIndexedDb(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('projects', id);
}

export function serializeProjectToJsonBlob(project: EditorProjectData): Blob {
  const bytes = new Uint8Array(project.pdfBytes);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const base64Pdf = btoa(binary);

  const payload = {
    version: 1,
    id: project.id,
    name: project.name,
    updatedAt: project.updatedAt,
    pdfFileName: project.pdfFileName,
    pdfBase64: base64Pdf,
    annotations: project.annotations,
    ...(Array.isArray(project.shapes) && project.shapes.length > 0
      ? { shapes: project.shapes }
      : {}),
    companionHtml: project.companionHtml,
    companionPagesHtml: project.companionPagesHtml,
    ...(typeof project.companionLineHeight === 'number'
      ? { companionLineHeight: project.companionLineHeight }
      : {}),
    ...(typeof project.companionWidthPt === 'number'
      ? { companionWidthPt: project.companionWidthPt }
      : {}),
    arrows: project.arrows,
  };

  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export async function parseProjectFromJsonFile(file: File): Promise<EditorProjectData> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!parsed || parsed.version !== 1 || typeof parsed.pdfBase64 !== 'string') {
    throw new Error('Ungültige Projektdatei (.lokalpdf.json).');
  }
  const binary = atob(parsed.pdfBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return {
    version: 1,
    id: parsed.id || crypto.randomUUID(),
    name: parsed.name || file.name,
    updatedAt: Date.now(),
    pdfFileName: parsed.pdfFileName || 'Dokument.pdf',
    pdfBytes: bytes.buffer,
    annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
    shapes: Array.isArray(parsed.shapes) ? parsed.shapes : undefined,
    companionHtml: typeof parsed.companionHtml === 'string' ? parsed.companionHtml : '',
    companionPagesHtml: Array.isArray(parsed.companionPagesHtml)
      ? parsed.companionPagesHtml.map((x: unknown) => (typeof x === 'string' ? x : ''))
      : undefined,
    companionLineHeight:
      typeof parsed.companionLineHeight === 'number' &&
      Number.isFinite(parsed.companionLineHeight)
        ? parsed.companionLineHeight
        : undefined,
    companionWidthPt:
      typeof parsed.companionWidthPt === 'number' && Number.isFinite(parsed.companionWidthPt)
        ? parsed.companionWidthPt
        : undefined,
    arrows: Array.isArray(parsed.arrows) ? parsed.arrows : [],
  };
}
