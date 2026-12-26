import { describe, expect, it } from 'vitest';
import {
  computeFrameDiff,
  downsampleToGrayscale,
  FrameDeduplicator,
} from '../../apps/extension/entrypoints/offscreen/dedup';

function makeSolidRgba(w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

function makeSolidGray(val: number, len = 64 * 36): Uint8Array {
  const buf = new Uint8Array(len);
  buf.fill(val);
  return buf;
}

describe('dedup utilities', () => {
  it('downsampleToGrayscale computes Rec.709 luminance accurately', () => {
    const red = makeSolidRgba(128, 72, 255, 0, 0);
    const green = makeSolidRgba(128, 72, 0, 255, 0);
    const blue = makeSolidRgba(128, 72, 0, 0, 255);

    const grayR = downsampleToGrayscale(red, 128, 72, 64, 36);
    const grayG = downsampleToGrayscale(green, 128, 72, 64, 36);
    const grayB = downsampleToGrayscale(blue, 128, 72, 64, 36);

    expect(grayR.length).toBe(64 * 36);
    expect(grayR[0]).toBeGreaterThanOrEqual(52);
    expect(grayR[0]).toBeLessThanOrEqual(56); // ~0.2126 * 255 = 54.2
    expect(grayG[0]).toBeGreaterThanOrEqual(180);
    expect(grayG[0]).toBeLessThanOrEqual(184); // ~0.7152 * 255 = 182.4
    expect(grayB[0]).toBeGreaterThanOrEqual(16);
    expect(grayB[0]).toBeLessThanOrEqual(20); // ~0.0722 * 255 = 18.4
  });

  it('computeFrameDiff returns zero for identical frames and high score for contrasting frames', () => {
    const a = makeSolidGray(30);
    const same = makeSolidGray(30);
    const b = makeSolidGray(230);

    const d0 = computeFrameDiff(a, same);
    expect(d0.pixelDelta).toBeCloseTo(0, 6);
    expect(d0.histogramDelta).toBeCloseTo(0, 6);
    expect(d0.combinedDelta).toBeCloseTo(0, 6);

    const d1 = computeFrameDiff(a, b);
    expect(d1.pixelDelta).toBeGreaterThan(0.75);
    expect(d1.histogramDelta).toBeCloseTo(1, 5);
    expect(d1.combinedDelta).toBeGreaterThan(0.8);
  });

  it('locks the first frame immediately and suppresses cursor blinks', () => {
    const dedup = new FrameDeduplicator({
      diffThreshold: 0.08,
      settleDurationMs: 1600,
    });

    const base = makeSolidGray(40);
    const first = dedup.evaluate({ grayscale: base, nowMs: 100 });
    expect(first.status).toBe('locked');

    // Tiny blinking cursor patch (10 pixels out of 2304)
    const blinked = base.slice();
    for (let i = 0; i < 10; i++) {
      blinked[i] = 255;
    }
    const blinkRes = dedup.evaluate({ grayscale: blinked, nowMs: 700 });
    expect(blinkRes.status).toBe('unchanged');
    expect(blinkRes.diffScore).toBeLessThan(0.08);
  });

  it('gates half-typed intermediate code changes until settleDurationMs elapses', () => {
    const dedup = new FrameDeduplicator({
      diffThreshold: 0.08,
      settleDurationMs: 1600,
      stabilityRatio: 0.45,
    });

    const slideA = makeSolidGray(20);
    const typing1 = makeSolidGray(90);
    const typing2 = makeSolidGray(165);
    const finalSlide = makeSolidGray(235);

    expect(dedup.evaluate({ grayscale: slideA, nowMs: 0 }).status).toBe('locked');

    // Change begins -> settling
    const r1 = dedup.evaluate({ grayscale: typing1, nowMs: 500 });
    expect(r1.status).toBe('settling');
    expect(r1.settledForMs).toBe(0);

    // Another big change resets settle timer
    const r2 = dedup.evaluate({ grayscale: typing2, nowMs: 1200 });
    expect(r2.status).toBe('settling');
    expect(r2.settledForMs).toBe(0);

    // Final slide arrives -> resets settle timer again
    const r3 = dedup.evaluate({ grayscale: finalSlide, nowMs: 2000 });
    expect(r3.status).toBe('settling');
    expect(r3.settledForMs).toBe(0);

    // Still before 1600ms
    const r4 = dedup.evaluate({ grayscale: finalSlide, nowMs: 3200 });
    expect(r4.status).toBe('settling');
    expect(r4.settledForMs).toBe(1200);

    // At 1600ms -> locked
    const r5 = dedup.evaluate({ grayscale: finalSlide, nowMs: 3600 });
    expect(r5.status).toBe('locked');
    expect(r5.settledForMs).toBeGreaterThanOrEqual(1600);

    // Same frame after lock -> unchanged
    expect(dedup.evaluate({ grayscale: finalSlide, nowMs: 4200 }).status).toBe('unchanged');
  });

  it('supports forceSnap, reset, updateConfig, and clones buffers defensively', () => {
    const dedup = new FrameDeduplicator({
      diffThreshold: 0.1,
      settleDurationMs: 2000,
    });

    const reusable = makeSolidGray(30);
    expect(dedup.evaluate({ grayscale: reusable, nowMs: 0 }).status).toBe('locked');

    // Mutate caller's buffer in-place — internal committed snapshot must remain 30!
    reusable.fill(240);
    const afterMutation = dedup.evaluate({ grayscale: reusable, nowMs: 200 });
    expect(afterMutation.status).toBe('settling');
    expect(afterMutation.diffScore).toBeGreaterThan(0.7);

    // Force snap bypasses settle window
    const snapped = dedup.evaluate({ grayscale: reusable, nowMs: 250, forceSnap: true });
    expect(snapped.status).toBe('locked');

    // Update threshold config
    dedup.updateConfig({ settleDurationMs: 500 });
    const nextSlide = makeSolidGray(10);
    expect(dedup.evaluate({ grayscale: nextSlide, nowMs: 1000 }).status).toBe('settling');
    expect(dedup.evaluate({ grayscale: nextSlide, nowMs: 1500 }).status).toBe('locked');

    // Reset makes next frame lock immediately
    dedup.reset();
    expect(dedup.evaluate({ grayscale: makeSolidGray(120), nowMs: 2000 }).status).toBe('locked');
  });

  it('detects localized dark-mode IDE code edits while ignoring cursor blinks', () => {
    const dedup = new FrameDeduplicator({
      diffThreshold: 0.03,
      settleDurationMs: 1600,
    });

    const base = makeSolidGray(32);
    expect(dedup.evaluate({ grayscale: base, nowMs: 0 }).status).toBe('locked');

    // Tiny blinking cursor (~0.4% of cells) -> stays unchanged
    const blink = base.slice();
    for (let i = 0; i < 10; i++) blink[i] = 220;
    expect(dedup.evaluate({ grayscale: blink, nowMs: 600 }).status).toBe('unchanged');

    // Localized 5% code addition (e.g. 4-6 new lines in Eclipse dark mode)
    const edited = base.slice();
    const changedCount = Math.floor(edited.length * 0.05);
    for (let i = 0; i < changedCount; i++) edited[200 + i] = 110;
    const diff = computeFrameDiff(base, edited);
    expect(diff.changedCellRatio).toBeGreaterThanOrEqual(0.045);
    expect(diff.combinedDelta).toBeGreaterThanOrEqual(0.03);

    expect(dedup.evaluate({ grayscale: edited, nowMs: 1200 }).status).toBe('settling');
    expect(dedup.evaluate({ grayscale: edited, nowMs: 2800 }).status).toBe('locked');
  });

  it('locks continuous live-typing once maxPendingDurationMs elapses', () => {
    const dedup = new FrameDeduplicator({
      diffThreshold: 0.03,
      settleDurationMs: 1600,
      maxPendingDurationMs: 4000,
      stabilityRatio: 0.45,
    });

    const base = makeSolidGray(30);
    expect(dedup.evaluate({ grayscale: base, nowMs: 0 }).status).toBe('locked');

    // Keep changing every 600ms without ever pausing for 1600ms
    const statuses: string[] = [];
    for (let step = 1; step <= 8; step++) {
      const frame = base.slice();
      for (let i = 0; i < step * 140; i++) {
        frame[i] = 160;
      }
      statuses.push(dedup.evaluate({ grayscale: frame, nowMs: step * 600 }).status);
    }

    // Should lock once total pending time reaches 4000ms (step 7 = 4200ms)
    expect(statuses).toContain('locked');
    expect(statuses.slice(0, 6).every((s) => s === 'settling')).toBe(true);
  });

  it('detects thin new code lines on 160x90 dark-mode IDE grids', () => {
    const w = 160;
    const h = 90;
    const dedup = new FrameDeduplicator({
      diffThreshold: 0.03,
      settleDurationMs: 1600,
    });

    // Dark IDE background (lum 30)
    const base = new Uint8Array(w * h).fill(30);
    expect(dedup.evaluate({ grayscale: base, nowMs: 0 }).status).toBe('locked');

    // Add ~3 thin lines of code (only 3 rows x ~100 cells = ~2.1% of grid, bright text lum 120)
    const withNewLines = base.slice();
    for (const row of [45, 52, 59]) {
      for (let x = 25; x < 125; x++) {
        withNewLines[row * w + x] = 120;
      }
    }

    const diff = computeFrameDiff(base, withNewLines);
    expect(diff.changedCellRatio).toBeGreaterThan(0.02);
    expect(diff.combinedDelta).toBeGreaterThanOrEqual(0.03);
    expect(dedup.evaluate({ grayscale: withNewLines, nowMs: 600 }).status).toBe('settling');
    expect(dedup.evaluate({ grayscale: withNewLines, nowMs: 2200 }).status).toBe('locked');
  });
});
