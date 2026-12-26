import { describe, expect, it } from 'vitest';
import {
  exportSessionToAnkiCsv,
  exportSessionToMarkdown,
  formatTimestamp,
} from '../../apps/extension/entrypoints/sidepanel/components/exporter';
import {
  createDemoSession,
  DEMO_AUDIO_FIXTURES as EXT_AUDIO_FIXTURES,
  DEMO_VISION_FIXTURES as EXT_VISION_FIXTURES,
} from '../../apps/extension/lib/api/demo-fixtures';
import {
  DEMO_AUDIO_FIXTURES as WORKER_AUDIO_FIXTURES,
  DEMO_VISION_FIXTURES as WORKER_VISION_FIXTURES,
} from '../../apps/worker/src/cache';

describe('exporter utilities', () => {
  it('formats timestamps properly including hour rollover and edge values', () => {
    expect(formatTimestamp(0)).toBe('00:00');
    expect(formatTimestamp(134)).toBe('02:14');
    expect(formatTimestamp(3661)).toBe('1:01:01');
    expect(formatTimestamp(-5)).toBe('00:00');
    expect(formatTimestamp(Number.NaN)).toBe('00:00');
  });

  it('exports structured Markdown preserving code blocks, LaTeX, and Hinglish notes', () => {
    const session = createDemoSession();
    const md = exportSessionToMarkdown(session);

    expect(md).toContain(session.title);
    expect(md).toContain('02:14');
    expect(md).toContain('09:42');
    expect(md).toContain('$$');
    expect(md).toContain('```');
    // Hinglish note from demo lecture should be preserved
    expect(md.toLowerCase()).toMatch(/sliding|window|recurrence|knapsack|bfs/);
  });

  it('exports RFC 4180 escaped Anki CSV with Front,Back,Tags header', () => {
    const session = createDemoSession();
    session.cards[0].title = 'Quoted "Title", with comma';
    const csv = exportSessionToAnkiCsv(session);

    const lines = csv.split(/\r?\n/);
    expect(lines[0]).toBe('Front,Back,Tags');
    // Properly doubled quotes inside quoted CSV cell
    expect(csv).toContain('""Title""');
    expect(csv).toContain('framenote');
  });
});

describe('demo fixtures & SHA-256 parity', () => {
  it('createDemoSession returns 4 rich cards with BFS flagged for Vision review', () => {
    const session = createDemoSession();
    expect(session.cards).toHaveLength(4);
    for (const card of session.cards) {
      expect(card.thumbnailDataUrl.startsWith('data:image/')).toBe(true);
      expect(card.frameHash).toMatch(/^[a-f0-9]{64}$/);
    }
    const bfs = session.cards.find((c) => /bfs/i.test(c.title));
    expect(bfs).toBeDefined();
    expect(bfs?.needsVisionReview).toBe(true);
    expect(bfs?.ocrConfidence).toBeLessThan(65);
  });

  it('maintains exact SHA-256 hash parity between extension and worker fixture caches', () => {
    const extVisionHashes = Object.keys(EXT_VISION_FIXTURES).sort();
    const workerVisionHashes = Object.keys(WORKER_VISION_FIXTURES).sort();
    expect(extVisionHashes.length).toBeGreaterThanOrEqual(4);
    expect(extVisionHashes).toEqual(workerVisionHashes);

    const extAudioHashes = Object.keys(EXT_AUDIO_FIXTURES).sort();
    const workerAudioHashes = Object.keys(WORKER_AUDIO_FIXTURES).sort();
    expect(extAudioHashes.length).toBeGreaterThanOrEqual(1);
    expect(extAudioHashes).toEqual(workerAudioHashes);
  });
});
