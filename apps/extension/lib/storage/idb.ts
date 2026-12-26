import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

const DB_NAME = 'framenote-media-db';
const DB_VERSION = 1;

interface FrameRecord {
  key: string;
  dataUrl: string;
  savedAt: number;
}

interface AudioRecord {
  key: string;
  base64: string;
  mimeType: string;
  savedAt: number;
}

interface FrameNoteMediaDB extends DBSchema {
  frames: {
    key: string;
    value: FrameRecord;
  };
  audio: {
    key: string;
    value: AudioRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<FrameNoteMediaDB>> | null = null;
const memoryFrames = new Map<string, FrameRecord>();
const memoryAudio = new Map<string, AudioRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

async function getDb(): Promise<IDBPDatabase<FrameNoteMediaDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FrameNoteMediaDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('frames')) {
          db.createObjectStore('frames', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('audio')) {
          db.createObjectStore('audio', { keyPath: 'key' });
        }
      },
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export async function saveFrameImage(key: string, dataUrl: string): Promise<void> {
  const record: FrameRecord = { key, dataUrl, savedAt: Date.now() };
  if (!hasIndexedDb()) {
    memoryFrames.set(key, record);
    return;
  }
  const db = await getDb();
  await db.put('frames', record);
}

export async function getFrameImage(key: string): Promise<string | null> {
  if (!hasIndexedDb()) {
    return memoryFrames.get(key)?.dataUrl ?? null;
  }
  const db = await getDb();
  const record = await db.get('frames', key);
  return record?.dataUrl ?? null;
}

export async function deleteFrameImage(key: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFrames.delete(key);
    return;
  }
  const db = await getDb();
  await db.delete('frames', key);
}

export async function saveAudioClip(key: string, base64: string, mimeType: string): Promise<void> {
  const record: AudioRecord = { key, base64, mimeType, savedAt: Date.now() };
  if (!hasIndexedDb()) {
    memoryAudio.set(key, record);
    return;
  }
  const db = await getDb();
  await db.put('audio', record);
}

export async function getAudioClip(key: string): Promise<{ base64: string; mimeType: string } | null> {
  if (!hasIndexedDb()) {
    const record = memoryAudio.get(key);
    return record ? { base64: record.base64, mimeType: record.mimeType } : null;
  }
  const db = await getDb();
  const record = await db.get('audio', key);
  return record ? { base64: record.base64, mimeType: record.mimeType } : null;
}

export async function clearMediaStore(): Promise<void> {
  memoryFrames.clear();
  memoryAudio.clear();
  if (!hasIndexedDb()) {
    return;
  }
  const db = await getDb();
  const tx = db.transaction(['frames', 'audio'], 'readwrite');
  await Promise.all([
    tx.objectStore('frames').clear(),
    tx.objectStore('audio').clear(),
    tx.done,
  ]);
}
