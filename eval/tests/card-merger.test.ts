import { describe, expect, it } from 'vitest';
import {
  getLatestCard,
  mergeCardInPlace,
  shouldMergeIntoCard,
} from '../../apps/extension/lib/card-merger';
import type { StudyCard } from '../../apps/extension/lib/types';

function makeCard(overrides: Partial<StudyCard> = {}): StudyCard {
  return {
    id: 'card-1',
    sessionId: 'sess-1',
    timestampSec: 410,
    capturedAt: 1_000,
    frameHash: 'hash-a',
    imageKey: 'frame:hash-a',
    thumbnailDataUrl: 'data:image/jpeg;base64,AAA=',
    provenance: 'vision-ai',
    category: 'code',
    ocrConfidence: 95,
    needsVisionReview: false,
    visionStatus: 'done',
    title: 'Java Implementation of Merge Sort',
    markdown: [
      '```java',
      'private static void mergeSort(int[] array) {',
      '    int length = array.length;',
      '    if (length <= 1) return; //base case',
      '    int middle = length / 2;',
      '}',
      '```',
    ].join('\n'),
    codeBlocks: [
      {
        language: 'java',
        code: [
          'private static void mergeSort(int[] array) {',
          '    int length = array.length;',
          '    if (length <= 1) return; //base case',
          '    int middle = length / 2;',
          '}',
        ].join('\n'),
      },
    ],
    latexBlocks: [],
    audioNotes: [
      {
        startSec: 408,
        endSec: 422,
        text: 'Yahan base case check kar rahe hain ki array length <= 1 ho toh return kar do.',
        provider: 'demo-fixture',
      },
    ],
    rawOcrText: 'mergeSort array length middle',
    darkModeInverted: true,
    ...overrides,
  };
}

describe('card-merger', () => {
  it('merges incremental Java Merge Sort code updates in-place while preserving id and audioNotes', () => {
    const prev = makeCard();
    const next = makeCard({
      id: 'card-2',
      timestampSec: 469,
      capturedAt: 2_000,
      frameHash: 'hash-b',
      imageKey: 'frame:hash-b',
      title: 'Merge Sort Array Splitting',
      markdown: [
        '```java',
        'private static void mergeSort(int[] array) {',
        '    int length = array.length;',
        '    if (length <= 1) return; //base case',
        '    int middle = length / 2;',
        '    int[] leftArray = new int[middle];',
        '    int[] rightArray = new int[length - middle];',
        '    int i = 0; //left array',
        '    int j = 0; //right array',
        '    for (; i < length; i++) {',
        '    }',
        '}',
        '```',
      ].join('\n'),
      codeBlocks: [
        {
          language: 'java',
          code: [
            'private static void mergeSort(int[] array) {',
            '    int length = array.length;',
            '    if (length <= 1) return; //base case',
            '    int middle = length / 2;',
            '    int[] leftArray = new int[middle];',
            '    int[] rightArray = new int[length - middle];',
            '    int i = 0; //left array',
            '    int j = 0; //right array',
            '    for (; i < length; i++) {',
            '    }',
            '}',
          ].join('\n'),
        },
      ],
      audioNotes: [],
      rawOcrText: 'mergeSort array length middle leftArray rightArray',
    });

    expect(shouldMergeIntoCard(prev, next, 0.07)).toBe(true);

    const merged = mergeCardInPlace(prev, next);
    expect(merged.id).toBe('card-1');
    expect(merged.timestampSec).toBe(469);
    expect(merged.frameHash).toBe('hash-b');
    expect(merged.imageKey).toBe('frame:hash-b');
    expect(merged.markdown).toContain('leftArray');
    expect(merged.markdown).toContain('rightArray');
    expect(merged.audioNotes).toHaveLength(1);
    expect(merged.audioNotes[0].text).toContain('base case');
  });

  it('merges incremental chalkboard math derivation steps in-place', () => {
    const prev = makeCard({
      category: 'math',
      title: 'Direction Cosines of Unit Vector',
      markdown: '$$l = \\cos\\frac{\\pi}{3} = \\frac{1}{2}$$\n$$m = \\cos\\frac{\\pi}{4} = \\frac{1}{\\sqrt{2}}$$',
      codeBlocks: [],
      latexBlocks: ['l = \\cos\\frac{\\pi}{3} = \\frac{1}{2}', 'm = \\cos\\frac{\\pi}{4} = \\frac{1}{\\sqrt{2}}'],
      rawOcrText: 'l cos pi 3 m cos pi 4',
    });
    const next = makeCard({
      id: 'card-2',
      frameHash: 'hash-math-2',
      timestampSec: 1740,
      capturedAt: 2_500,
      category: 'math',
      title: 'Vector Algebra Direction Cosines',
      markdown:
        '$$l = \\cos\\frac{\\pi}{3} = \\frac{1}{2}$$\n$$m = \\cos\\frac{\\pi}{4} = \\frac{1}{\\sqrt{2}}$$\n$$l^2 + m^2 + n^2 = 1$$\n$$\\cos\\theta = \\frac{1}{2} \\implies \\theta = \\frac{\\pi}{3}$$',
      codeBlocks: [],
      latexBlocks: [
        'l = \\cos\\frac{\\pi}{3} = \\frac{1}{2}',
        'm = \\cos\\frac{\\pi}{4} = \\frac{1}{\\sqrt{2}}',
        'l^2 + m^2 + n^2 = 1',
        '\\cos\\theta = \\frac{1}{2} \\implies \\theta = \\frac{\\pi}{3}',
      ],
      rawOcrText: 'l cos pi 3 m cos pi 4 theta acute',
    });

    expect(shouldMergeIntoCard(prev, next, 0.12)).toBe(true);
    const merged = mergeCardInPlace(prev, next);
    expect(merged.id).toBe('card-1');
    expect(merged.markdown).toContain('\\theta = \\frac{\\pi}{3}');
  });

  it('does not merge when switching to a different topic or incompatible category', () => {
    const codeCard = makeCard();
    const bfsDiagram = makeCard({
      id: 'card-2',
      frameHash: 'hash-bfs',
      category: 'diagram',
      title: 'BFS vs DFS Queue Diagram',
      markdown: 'client -> queue -> graph node visited order',
      codeBlocks: [],
      latexBlocks: [],
      rawOcrText: 'BFS DFS queue stack graph node edge',
    });
    expect(shouldMergeIntoCard(codeCard, bfsDiagram, 0.65)).toBe(false);

    const mathA = makeCard({
      category: 'math',
      title: 'Vector Algebra Unit Vector',
      markdown: '$$l^2 + m^2 + n^2 = 1$$',
      codeBlocks: [],
      latexBlocks: ['l^2 + m^2 + n^2 = 1'],
      rawOcrText: 'vector algebra cosines theta',
    });
    const integralB = makeCard({
      id: 'card-3',
      frameHash: 'hash-int',
      category: 'math',
      title: 'Integration by Parts Definite Integral',
      markdown: '$$\\int_0^\\infty x e^{-x^2} dx = \\frac{1}{2}$$',
      codeBlocks: [],
      latexBlocks: ['\\int_0^\\infty x e^{-x^2} dx = \\frac{1}{2}'],
      rawOcrText: 'integral exponential infinity dx',
    });
    expect(shouldMergeIntoCard(mathA, integralB, 0.55)).toBe(false);
  });

  it('never overwrites manually edited cards', () => {
    const edited = makeCard({ provenance: 'edited' });
    const sameHash = makeCard({ id: 'card-2', frameHash: edited.frameHash });
    expect(shouldMergeIntoCard(edited, sameHash, 0.02)).toBe(false);
  });

  it('getLatestCard returns card with highest capturedAt (tie-breaking on timestampSec)', () => {
    const c1 = makeCard({ id: 'a', capturedAt: 1000, timestampSec: 100 });
    const c2 = makeCard({ id: 'b', capturedAt: 2000, timestampSec: 200 });
    const c3 = makeCard({ id: 'c', capturedAt: 2000, timestampSec: 300 });
    expect(getLatestCard([])).toBeNull();
    expect(getLatestCard([c1, c2, c3])?.id).toBe('c');
  });
});
