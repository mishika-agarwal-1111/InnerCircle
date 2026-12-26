import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearMediaStore,
  deleteFrameImage,
  getAudioClip,
  getFrameImage,
  saveAudioClip,
  saveFrameImage,
} from '../../apps/extension/lib/storage/idb';
import {
  clearAllStorage,
  deleteSession,
  loadSessions,
  loadSettings,
  saveSessions,
  saveSettings,
  upsertSession,
} from '../../apps/extension/lib/storage/session-store';
import { DEFAULT_SETTINGS, type StudySession } from '../../apps/extension/lib/types';

function makeSession(id: string, updatedAt: number, title = id): StudySession {
  return {
    id,
    title,
    source: 'youtube-tab',
    createdAt: updatedAt - 1000,
    updatedAt,
    cards: [],
  };
}

describe('storage/idb fallback', () => {
  beforeEach(async () => {
    await clearMediaStore();
  });

  it('saves, retrieves, and deletes frame images', async () => {
    await saveFrameImage('frame-1', 'data:image/jpeg;base64,AAA=');
    expect(await getFrameImage('frame-1')).toBe('data:image/jpeg;base64,AAA=');
    expect(await getFrameImage('missing')).toBeNull();

    await deleteFrameImage('frame-1');
    expect(await getFrameImage('frame-1')).toBeNull();
  });

  it('saves, retrieves, and clears audio clips', async () => {
    await saveAudioClip('aud-1', 'UklGRg==', 'audio/webm');
    const clip = await getAudioClip('aud-1');
    expect(clip).toEqual({ base64: 'UklGRg==', mimeType: 'audio/webm' });

    await clearMediaStore();
    expect(await getAudioClip('aud-1')).toBeNull();
  });
});

describe('storage/session-store fallback', () => {
  beforeEach(async () => {
    await clearAllStorage();
  });

  it('saves, loads, upserts sorted desc, and deletes sessions', async () => {
    vi.useFakeTimers();
    try {
      expect(await loadSessions()).toEqual([]);

      await saveSessions([makeSession('s1', 1000), makeSession('s2', 2000)]);
      vi.setSystemTime(3000);
      const afterUpsert = await upsertSession(makeSession('s3', 3000, 'Newest'));
      expect(afterUpsert.map((s) => s.id)).toEqual(['s3', 's2', 's1']);

      // Updating existing session bumps updatedAt and keeps list sorted desc
      vi.setSystemTime(5000);
      const updatedS1 = makeSession('s1', 5000, 'Updated S1');
      const reordered = await upsertSession(updatedS1);
      expect(reordered[0].id).toBe('s1');
      expect(reordered[0].title).toBe('Updated S1');
      expect(reordered[0].updatedAt).toBe(5000);

      const afterDelete = await deleteSession('s2');
      expect(afterDelete.map((s) => s.id)).toEqual(['s1', 's3']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns DEFAULT_SETTINGS and merges partial persisted settings', async () => {
    const defaults = await loadSettings();
    expect(defaults).toEqual(DEFAULT_SETTINGS);

    await saveSettings({
      ...DEFAULT_SETTINGS,
      demoMode: true,
      visionConfidenceThreshold: 72,
    });
    const loaded = await loadSettings();
    expect(loaded.demoMode).toBe(true);
    expect(loaded.visionConfidenceThreshold).toBe(72);
    expect(loaded.workerBaseUrl).toBe(DEFAULT_SETTINGS.workerBaseUrl);

    await clearAllStorage();
    expect(await loadSessions()).toEqual([]);
  });
});
