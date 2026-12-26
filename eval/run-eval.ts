import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preprocessRgba } from '../apps/extension/lib/ocr/preprocess';
import { scoreAndStructureOcr } from '../apps/extension/lib/ocr/confidence';
import { FrameDeduplicator } from '../apps/extension/entrypoints/offscreen/dedup';
import { buildDedupTestSequence, EVAL_DATASET, type FixtureDomain } from './sample-fixtures/dataset';

export interface PerFrameResult {
  id: string;
  label: string;
  domain: FixtureDomain;
  expectedDarkMode: boolean;
  actualDarkMode: boolean;
  darkModeCorrect: boolean;
  expectedCategory: string;
  actualCategory: string;
  categoryCorrect: boolean;
  expectedNeedsVision: boolean;
  actualNeedsVision: boolean;
  visionCorrect: boolean;
  ocrConfidence: number;
  meanLuminance: number;
  codeTokenHitRate: number | null;
  latexTokenHitRate: number | null;
}

export interface DedupStepResult {
  label: string;
  nowMs: number;
  expectedStatus: string;
  actualStatus: string;
  diffScore: number;
  passed: boolean;
}

export interface EvalScorecard {
  generatedAt: string;
  totalFrames: number;
  darkModeAccuracy: number;
  categoryAccuracy: number;
  visionPrecision: number;
  visionRecall: number;
  visionF1: number;
  visionConfusion: { tp: number; fp: number; fn: number; tn: number };
  weightedOverallAccuracy: number;
  avgConfidenceByDomain: Record<FixtureDomain, number>;
  dedupAccuracy: number;
  dedupStepsPassed: number;
  dedupStepsTotal: number;
  thresholds: { minWeightedAccuracy: number; minVisionF1: number };
  passed: boolean;
  frames: PerFrameResult[];
  dedupSteps: DedupStepResult[];
}

function tokenHitRate(haystack: string, expectedTokens: string[]): number | null {
  if (expectedTokens.length === 0) return null;
  const lower = haystack.toLowerCase();
  const hits = expectedTokens.filter((tok) => lower.includes(tok.toLowerCase())).length;
  return hits / expectedTokens.length;
}

export function runEvaluation(): EvalScorecard {
  const frames: PerFrameResult[] = [];
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;

  const confByDomain: Record<FixtureDomain, number[]> = {
    coding: [],
    slide: [],
    'math-diagram': [],
  };

  for (const fixture of EVAL_DATASET) {
    const prep = preprocessRgba(
      fixture.image.rgba,
      fixture.image.width,
      fixture.image.height,
      { enableDarkModeInversion: true, contrastStretch: true },
    );

    const ocr = scoreAndStructureOcr(fixture.ocrText, fixture.ocrWords, 65);
    const darkModeCorrect = prep.darkModeInverted === fixture.expectedDarkModeInversion;
    const categoryCorrect = ocr.category === fixture.expectedCategory;
    const visionCorrect = ocr.needsVisionReview === fixture.expectedNeedsVision;

    if (fixture.expectedNeedsVision && ocr.needsVisionReview) tp++;
    else if (!fixture.expectedNeedsVision && ocr.needsVisionReview) fp++;
    else if (fixture.expectedNeedsVision && !ocr.needsVisionReview) fn++;
    else tn++;

    confByDomain[fixture.domain].push(ocr.averageConfidence);

    frames.push({
      id: fixture.id,
      label: fixture.label,
      domain: fixture.domain,
      expectedDarkMode: fixture.expectedDarkModeInversion,
      actualDarkMode: prep.darkModeInverted,
      darkModeCorrect,
      expectedCategory: fixture.expectedCategory,
      actualCategory: ocr.category,
      categoryCorrect,
      expectedNeedsVision: fixture.expectedNeedsVision,
      actualNeedsVision: ocr.needsVisionReview,
      visionCorrect,
      ocrConfidence: Number(ocr.averageConfidence.toFixed(1)),
      meanLuminance: Number(prep.meanLuminance.toFixed(1)),
      codeTokenHitRate: tokenHitRate(ocr.formattedMarkdown, fixture.expectedCodeTokens),
      latexTokenHitRate: tokenHitRate(
        `${ocr.formattedMarkdown}\n${ocr.latexBlocks.join('\n')}`,
        fixture.expectedLatexTokens,
      ),
    });
  }

  const totalFrames = frames.length;
  const darkModeAccuracy = frames.filter((f) => f.darkModeCorrect).length / totalFrames;
  const categoryAccuracy = frames.filter((f) => f.categoryCorrect).length / totalFrames;
  const visionPrecision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const visionRecall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const visionF1 =
    visionPrecision + visionRecall === 0
      ? 0
      : (2 * visionPrecision * visionRecall) / (visionPrecision + visionRecall);

  const avg = (nums: number[]) =>
    nums.length === 0 ? 0 : Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1));

  const avgConfidenceByDomain: Record<FixtureDomain, number> = {
    coding: avg(confByDomain.coding),
    slide: avg(confByDomain.slide),
    'math-diagram': avg(confByDomain['math-diagram']),
  };

  // Run deterministic dedup stability sequence
  const dedup = new FrameDeduplicator({
    diffThreshold: 0.08,
    settleDurationMs: 1600,
    sampleWidth: 64,
    sampleHeight: 36,
    stabilityRatio: 0.45,
  });
  const dedupSeq = buildDedupTestSequence();
  const dedupSteps: DedupStepResult[] = dedupSeq.map((step) => {
    const decision = dedup.evaluate({
      grayscale: step.grayscale,
      nowMs: step.nowMs,
      forceSnap: step.forceSnap,
    });
    return {
      label: step.label,
      nowMs: step.nowMs,
      expectedStatus: step.expectedStatus,
      actualStatus: decision.status,
      diffScore: Number(decision.diffScore.toFixed(4)),
      passed: decision.status === step.expectedStatus,
    };
  });

  const dedupStepsPassed = dedupSteps.filter((s) => s.passed).length;
  const dedupStepsTotal = dedupSteps.length;
  const dedupAccuracy = dedupStepsPassed / dedupStepsTotal;

  // Weighted accuracy: 25% dark-mode, 35% category, 25% vision gating, 15% dedup stability
  const weightedOverallAccuracy =
    0.25 * darkModeAccuracy +
    0.35 * categoryAccuracy +
    0.25 * ((tp + tn) / totalFrames) +
    0.15 * dedupAccuracy;

  const minWeightedAccuracy = 0.85;
  const minVisionF1 = 0.8;
  const passed = weightedOverallAccuracy >= minWeightedAccuracy && visionF1 >= minVisionF1;

  return {
    generatedAt: new Date().toISOString(),
    totalFrames,
    darkModeAccuracy: Number(darkModeAccuracy.toFixed(4)),
    categoryAccuracy: Number(categoryAccuracy.toFixed(4)),
    visionPrecision: Number(visionPrecision.toFixed(4)),
    visionRecall: Number(visionRecall.toFixed(4)),
    visionF1: Number(visionF1.toFixed(4)),
    visionConfusion: { tp, fp, fn, tn },
    weightedOverallAccuracy: Number(weightedOverallAccuracy.toFixed(4)),
    avgConfidenceByDomain,
    dedupAccuracy: Number(dedupAccuracy.toFixed(4)),
    dedupStepsPassed,
    dedupStepsTotal,
    thresholds: { minWeightedAccuracy, minVisionF1 },
    passed,
    frames,
    dedupSteps,
  };
}

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

export function renderScorecardMarkdown(scorecard: EvalScorecard): string {
  const lines: string[] = [
    '# FrameNote Evaluation Scorecard',
    '',
    `Generated: ${scorecard.generatedAt}`,
    `Status: **${scorecard.passed ? 'PASS' : 'FAIL'}**`,
    '',
    '## Summary Metrics',
    '',
    '| Metric | Value | Threshold |',
    '| --- | ---: | ---: |',
    `| Total Labeled Frames | ${scorecard.totalFrames} | 30 |`,
    `| Dark-Mode Detection Accuracy | ${pct(scorecard.darkModeAccuracy)} | - |`,
    `| Category Classification Accuracy | ${pct(scorecard.categoryAccuracy)} | - |`,
    `| Tier 2 Vision Precision | ${pct(scorecard.visionPrecision)} | - |`,
    `| Tier 2 Vision Recall | ${pct(scorecard.visionRecall)} | - |`,
    `| Tier 2 Vision F1 | ${scorecard.visionF1.toFixed(3)} | >= ${scorecard.thresholds.minVisionF1.toFixed(2)} |`,
    `| Dedup Stability Accuracy | ${pct(scorecard.dedupAccuracy)} (${scorecard.dedupStepsPassed}/${scorecard.dedupStepsTotal}) | - |`,
    `| **Weighted Overall Accuracy** | **${pct(scorecard.weightedOverallAccuracy)}** | **>= ${pct(scorecard.thresholds.minWeightedAccuracy)}** |`,
    '',
    '## Average OCR Confidence by Domain',
    '',
    '| Domain | Avg Confidence |',
    '| --- | ---: |',
    `| coding | ${scorecard.avgConfidenceByDomain.coding}% |`,
    `| slide | ${scorecard.avgConfidenceByDomain.slide}% |`,
    `| math-diagram | ${scorecard.avgConfidenceByDomain['math-diagram']}% |`,
    '',
    '## Tier 2 Vision Escalation Confusion Matrix',
    '',
    `- TP: ${scorecard.visionConfusion.tp} | FP: ${scorecard.visionConfusion.fp} | FN: ${scorecard.visionConfusion.fn} | TN: ${scorecard.visionConfusion.tn}`,
    '',
    '## Dedup Stability Sequence',
    '',
    '| Time (ms) | Step | Expected | Actual | Diff | Pass |',
    '| ---: | --- | --- | --- | ---: | :---: |',
    ...scorecard.dedupSteps.map(
      (s) =>
        `| ${s.nowMs} | ${s.label} | ${s.expectedStatus} | ${s.actualStatus} | ${s.diffScore.toFixed(4)} | ${s.passed ? 'OK' : 'FAIL'} |`,
    ),
    '',
    '## Per-Frame Results',
    '',
    '| ID | Domain | Label | Dark (exp/act) | Category (exp/act) | Vision (exp/act) | Conf | Lum |',
    '| --- | --- | --- | :---: | :---: | :---: | ---: | ---: |',
    ...scorecard.frames.map(
      (f) =>
        `| ${f.id} | ${f.domain} | ${f.label} | ${f.expectedDarkMode ? 'Y' : 'N'}/${f.actualDarkMode ? 'Y' : 'N'} ${f.darkModeCorrect ? 'OK' : 'X'} | ${f.expectedCategory}/${f.actualCategory} ${f.categoryCorrect ? 'OK' : 'X'} | ${f.expectedNeedsVision ? 'Y' : 'N'}/${f.actualNeedsVision ? 'Y' : 'N'} ${f.visionCorrect ? 'OK' : 'X'} | ${f.ocrConfidence}% | ${f.meanLuminance} |`,
    ),
    '',
  ];
  return lines.join('\n');
}

const isMainModule = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  const scorecard = runEvaluation();
  const here = dirname(fileURLToPath(import.meta.url));
  const jsonPath = resolve(here, 'scorecard.json');
  const mdPath = resolve(here, 'scorecard.md');

  writeFileSync(jsonPath, JSON.stringify(scorecard, null, 2), 'utf-8');
  writeFileSync(mdPath, renderScorecardMarkdown(scorecard), 'utf-8');

  console.log(`FrameNote Eval Scorecard (${scorecard.totalFrames} frames)`);
  console.log(`  Dark-mode accuracy:        ${pct(scorecard.darkModeAccuracy)}`);
  console.log(`  Category accuracy:         ${pct(scorecard.categoryAccuracy)}`);
  console.log(
    `  Vision escalation P/R/F1:  ${scorecard.visionPrecision.toFixed(3)} / ${scorecard.visionRecall.toFixed(3)} / ${scorecard.visionF1.toFixed(3)}`,
  );
  console.log(
    `  Dedup stability:           ${pct(scorecard.dedupAccuracy)} (${scorecard.dedupStepsPassed}/${scorecard.dedupStepsTotal})`,
  );
  console.log(
    `  Avg OCR confidence:        coding=${scorecard.avgConfidenceByDomain.coding}%, slide=${scorecard.avgConfidenceByDomain.slide}%, math-diagram=${scorecard.avgConfidenceByDomain['math-diagram']}%`,
  );
  console.log(`  Weighted overall accuracy: ${pct(scorecard.weightedOverallAccuracy)}`);
  console.log(`  Result:                    ${scorecard.passed ? 'PASS' : 'FAIL'}`);
  console.log(`  Wrote: ${jsonPath}`);
  console.log(`  Wrote: ${mdPath}`);

  if (!scorecard.passed) {
    process.exitCode = 1;
  }
}
