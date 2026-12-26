import { DEFAULT_SETTINGS, type FrameNoteSettings, type StudySession } from '../types';

export const SESSIONS_STORAGE_KEY = 'framenote_sessions_v1';
export const SETTINGS_STORAGE_KEY = 'framenote_settings_v1';

const memoryStore = new Map<string, unknown>();

function hasChromeStorageLocal(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

async function readValue<T>(key: string): Promise<T | undefined> {
  if (hasChromeStorageLocal()) {
    const result = await chrome.storage.local.get(key);
    return result[key] as T | undefined;
  }

  if (hasLocalStorage()) {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return undefined;
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }

  return memoryStore.get(key) as T | undefined;
}

async function writeValue<T>(key: string, value: T): Promise<void> {
  if (hasChromeStorageLocal()) {
    await chrome.storage.local.set({ [key]: value });
    return;
  }

  if (hasLocalStorage()) {
    localStorage.setItem(key, JSON.stringify(value));
    return;
  }

  memoryStore.set(key, value);
}

async function removeKeys(keys: string[]): Promise<void> {
  for (const key of keys) {
    memoryStore.delete(key);
  }

  if (hasChromeStorageLocal()) {
    await chrome.storage.local.remove(keys);
    return;
  }

  if (hasLocalStorage()) {
    for (const key of keys) {
      localStorage.removeItem(key);
    }
  }
}

function sortSessionsDesc(sessions: StudySession[]): StudySession[] {
  return [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadSessions(): Promise<StudySession[]> {
  const stored = await readValue<StudySession[]>(SESSIONS_STORAGE_KEY);
  if (!Array.isArray(stored)) {
    return [];
  }
  return sortSessionsDesc(stored);
}

export async function saveSessions(sessions: StudySession[]): Promise<void> {
  await writeValue(SESSIONS_STORAGE_KEY, sortSessionsDesc(sessions));
}

export async function upsertSession(session: StudySession): Promise<StudySession[]> {
  const sessions = await loadSessions();
  const updated: StudySession = {
    ...session,
    updatedAt: Date.now(),
  };

  const next = sessions.filter((existing) => existing.id !== session.id);
  next.push(updated);
  const sorted = sortSessionsDesc(next);
  await writeValue(SESSIONS_STORAGE_KEY, sorted);
  return sorted;
}

export async function deleteSession(sessionId: string): Promise<StudySession[]> {
  const sessions = await loadSessions();
  const next = sortSessionsDesc(sessions.filter((existing) => existing.id !== sessionId));
  await writeValue(SESSIONS_STORAGE_KEY, next);
  return next;
}

export async function loadSettings(): Promise<FrameNoteSettings> {
  const stored = await readValue<Partial<FrameNoteSettings>>(SETTINGS_STORAGE_KEY);
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
  };
}

export async function saveSettings(settings: FrameNoteSettings): Promise<void> {
  await writeValue(SETTINGS_STORAGE_KEY, { ...DEFAULT_SETTINGS, ...settings });
}

export async function clearAllStorage(): Promise<void> {
  await removeKeys([SESSIONS_STORAGE_KEY, SETTINGS_STORAGE_KEY]);
}
