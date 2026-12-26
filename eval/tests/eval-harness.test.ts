import { describe, expect, it } from 'vitest';
import { buildDedupTestSequence, EVAL_DATASET } from '../sample-fixtures/dataset';
import { runEvaluation } from '../run-eval';

describe('eval harness & 30-frame dataset', () => {
  it('contains exactly 30 labeled frames (10 coding, 10 slide, 10 math-diagram)', () => {
    expect(EVAL_DATASET).toHaveLength(30);
    expect(EVAL_DATASET.filter((f) => f.domain === 'coding')).toHaveLength(10);
    expect(EVAL_DATASET.filter((f) => f.domain === 'slide')).toHaveLength(10);
    expect(EVAL_DATASET.filter((f) => f.domain === 'math-diagram')).toHaveLength(10);

    const ids = new Set(EVAL_DATASET.map((f) => f.id));
    expect(ids.size).toBe(30);

    for (const fixture of EVAL_DATASET) {
      expect(fixture.image.rgba.length).toBe(fixture.image.width * fixture.image.height * 4);
      expect(fixture.ocrText.trim().length).toBeGreaterThan(0);
      expect(fixture.ocrWords.length).toBeGreaterThan(0);
    }
  });

  it('produces a valid deterministic dedup test sequence', () => {
    const seq = buildDedupTestSequence();
    expect(seq.length).toBeGreaterThanOrEqual(8);
    expect(seq[0].expectedStatus).toBe('locked');
    expect(seq.some((s) => s.expectedStatus === 'unchanged')).toBe(true);
    expect(seq.some((s) => s.expectedStatus === 'settling')).toBe(true);
  });

  it('meets weighted accuracy >= 85% and Vision escalation F1 >= 0.80', () => {
    const scorecard = runEvaluation();
    expect(scorecard.totalFrames).toBe(30);
    expect(scorecard.weightedOverallAccuracy).toBeGreaterThanOrEqual(0.85);
    expect(scorecard.visionF1).toBeGreaterThanOrEqual(0.8);
    expect(scorecard.passed).toBe(true);
  });
});
