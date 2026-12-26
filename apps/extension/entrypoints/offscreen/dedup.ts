export interface DedupConfig {
  diffThreshold: number;
  settleDurationMs: number;
  maxPendingDurationMs: number;
  sampleWidth: number;
  sampleHeight: number;
  stabilityRatio: number;
}

export interface DedupFrameInput {
  grayscale: Uint8Array;
  nowMs: number;
  forceSnap?: boolean;
}

export interface DedupDecision {
  status: 'unchanged' | 'settling' | 'locked';
  diffScore: number;
  pixelDelta: number;
  histogramDelta: number;
  settledForMs: number;
}

export interface FrameDiffResult {
  pixelDelta: number;
  histogramDelta: number;
  changedCellRatio: number;
  combinedDelta: number;
}

export const DEFAULT_DEDUP_CONFIG: DedupConfig = {
  diffThreshold: 0.03,
  settleDurationMs: 1600,
  maxPendingDurationMs: 8000,
  sampleWidth: 64,
  sampleHeight: 36,
  stabilityRatio: 0.45,
};

const HISTOGRAM_BINS = 16;
const PIXEL_WEIGHT = 0.65;
const HISTOGRAM_WEIGHT = 0.35;
const CELL_CHANGE_THRESHOLD = 8;
const CHANGED_CELL_BOOST = 1.8;

/**
 * Downsample an RGBA image buffer to a compact grayscale grid using Rec.709 luminance
 * and area-box averaging (falling back to nearest pixel when upsampling).
 */
export function downsampleToGrayscale(
  rgba: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  dstWidth: number = DEFAULT_DEDUP_CONFIG.sampleWidth,
  dstHeight: number = DEFAULT_DEDUP_CONFIG.sampleHeight,
): Uint8Array {
  const safeDstW = Math.max(0, Math.floor(dstWidth));
  const safeDstH = Math.max(0, Math.floor(dstHeight));
  const out = new Uint8Array(safeDstW * safeDstH);

  if (safeDstW === 0 || safeDstH === 0 || srcWidth <= 0 || srcHeight <= 0) {
    return out;
  }

  const maxAvailablePixels = Math.floor(rgba.length / 4);
  if (maxAvailablePixels === 0) {
    return out;
  }

  const scaleX = srcWidth / safeDstW;
  const scaleY = srcHeight / safeDstH;

  for (let dy = 0; dy < safeDstH; dy++) {
    let syStart = Math.floor(dy * scaleY);
    let syEnd = Math.floor((dy + 1) * scaleY);
    if (syEnd <= syStart) {
      syStart = Math.min(srcHeight - 1, Math.floor((dy + 0.5) * scaleY));
      syEnd = syStart + 1;
    }
    syStart = Math.max(0, Math.min(srcHeight - 1, syStart));
    syEnd = Math.max(syStart + 1, Math.min(srcHeight, syEnd));

    const dstRowOffset = dy * safeDstW;

    for (let dx = 0; dx < safeDstW; dx++) {
      let sxStart = Math.floor(dx * scaleX);
      let sxEnd = Math.floor((dx + 1) * scaleX);
      if (sxEnd <= sxStart) {
        sxStart = Math.min(srcWidth - 1, Math.floor((dx + 0.5) * scaleX));
        sxEnd = sxStart + 1;
      }
      sxStart = Math.max(0, Math.min(srcWidth - 1, sxStart));
      sxEnd = Math.max(sxStart + 1, Math.min(srcWidth, sxEnd));

      let sumLum = 0;
      let count = 0;

      for (let sy = syStart; sy < syEnd; sy++) {
        const srcRowOffset = sy * srcWidth;
        for (let sx = sxStart; sx < sxEnd; sx++) {
          const pixelIndex = srcRowOffset + sx;
          if (pixelIndex >= maxAvailablePixels) continue;
          const offset = pixelIndex * 4;
          const r = rgba[offset];
          const g = rgba[offset + 1];
          const b = rgba[offset + 2];
          sumLum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
          count++;
        }
      }

      if (count > 0) {
        const lum = Math.round(sumLum / count);
        out[dstRowOffset + dx] = lum < 0 ? 0 : lum > 255 ? 255 : lum;
      }
    }
  }

  return out;
}

/**
 * Compute normalized visual difference between two equal-sized grayscale buffers.
 * Combines pixel-wise mean absolute difference with a 16-bin histogram L1/2 delta.
 */
export function computeFrameDiff(prev: Uint8Array, next: Uint8Array): FrameDiffResult {
  const len = Math.min(prev.length, next.length);
  if (len === 0) {
    if (prev.length === next.length) {
      return { pixelDelta: 0, histogramDelta: 0, changedCellRatio: 0, combinedDelta: 0 };
    }
    return { pixelDelta: 1, histogramDelta: 1, changedCellRatio: 1, combinedDelta: 1 };
  }

  let absDiffSum = 0;
  let changedCells = 0;
  const histPrev = new Uint32Array(HISTOGRAM_BINS);
  const histNext = new Uint32Array(HISTOGRAM_BINS);

  for (let i = 0; i < len; i++) {
    const a = prev[i];
    const b = next[i];
    const diff = Math.abs(a - b);
    absDiffSum += diff;
    if (diff >= CELL_CHANGE_THRESHOLD) {
      changedCells++;
    }
    histPrev[a >> 4]++;
    histNext[b >> 4]++;
  }

  const pixelDelta = Math.min(1, Math.max(0, absDiffSum / (len * 255)));
  const changedCellRatio = Math.min(1, Math.max(0, changedCells / len));

  let histL1 = 0;
  for (let bin = 0; bin < HISTOGRAM_BINS; bin++) {
    histL1 += Math.abs(histPrev[bin] - histNext[bin]);
  }
  const histogramDelta = Math.min(1, Math.max(0, histL1 / (2 * len)));

  const globalDelta = PIXEL_WEIGHT * pixelDelta + HISTOGRAM_WEIGHT * histogramDelta;
  const combinedDelta = Math.min(
    1,
    Math.max(0, Math.max(globalDelta, changedCellRatio * CHANGED_CELL_BOOST)),
  );

  return { pixelDelta, histogramDelta, changedCellRatio, combinedDelta };
}

/**
 * Pure deterministic frame deduplicator with a settle/debounce window.
 * Filters out animations, scrolling code, cursor jitter, and mid-transition frames.
 */
export class FrameDeduplicator {
  private config: DedupConfig;
  private lastCommitted: Uint8Array | null = null;
  private pendingCandidate: Uint8Array | null = null;
  private pendingSinceMs: number | null = null;
  private changeStartedAtMs: number | null = null;

  constructor(config?: Partial<DedupConfig>) {
    this.config = { ...DEFAULT_DEDUP_CONFIG };
    if (config) {
      this.updateConfig(config);
    }
  }

  updateConfig(partial: Partial<DedupConfig>): void {
    if (typeof partial.diffThreshold === 'number' && Number.isFinite(partial.diffThreshold)) {
      this.config.diffThreshold = Math.min(1, Math.max(0, partial.diffThreshold));
    }
    if (typeof partial.settleDurationMs === 'number' && Number.isFinite(partial.settleDurationMs)) {
      this.config.settleDurationMs = Math.max(0, partial.settleDurationMs);
    }
    if (
      typeof partial.maxPendingDurationMs === 'number' &&
      Number.isFinite(partial.maxPendingDurationMs)
    ) {
      this.config.maxPendingDurationMs = Math.max(0, partial.maxPendingDurationMs);
    }
    if (typeof partial.sampleWidth === 'number' && Number.isFinite(partial.sampleWidth)) {
      this.config.sampleWidth = Math.max(1, Math.floor(partial.sampleWidth));
    }
    if (typeof partial.sampleHeight === 'number' && Number.isFinite(partial.sampleHeight)) {
      this.config.sampleHeight = Math.max(1, Math.floor(partial.sampleHeight));
    }
    if (typeof partial.stabilityRatio === 'number' && Number.isFinite(partial.stabilityRatio)) {
      this.config.stabilityRatio = Math.min(2, Math.max(0, partial.stabilityRatio));
    }
  }

  getConfig(): Readonly<DedupConfig> {
    return { ...this.config };
  }

  reset(): void {
    this.lastCommitted = null;
    this.pendingCandidate = null;
    this.pendingSinceMs = null;
    this.changeStartedAtMs = null;
  }

  evaluate(input: DedupFrameInput): DedupDecision {
    const { grayscale, nowMs, forceSnap } = input;

    // First frame ever: commit immediately so the session starts with context.
    if (this.lastCommitted === null) {
      this.lastCommitted = grayscale.slice();
      this.pendingCandidate = null;
      this.pendingSinceMs = null;
      this.changeStartedAtMs = null;
      return {
        status: 'locked',
        diffScore: 1,
        pixelDelta: 1,
        histogramDelta: 1,
        settledForMs: 0,
      };
    }

    const diffVsCommitted = computeFrameDiff(this.lastCommitted, grayscale);

    // Manual snap bypasses both diff threshold and settle window.
    if (forceSnap) {
      this.lastCommitted = grayscale.slice();
      this.pendingCandidate = null;
      this.pendingSinceMs = null;
      this.changeStartedAtMs = null;
      return {
        status: 'locked',
        diffScore: diffVsCommitted.combinedDelta,
        pixelDelta: diffVsCommitted.pixelDelta,
        histogramDelta: diffVsCommitted.histogramDelta,
        settledForMs: 0,
      };
    }

    // No meaningful change from last committed keyframe.
    if (diffVsCommitted.combinedDelta < this.config.diffThreshold) {
      this.pendingCandidate = null;
      this.pendingSinceMs = null;
      this.changeStartedAtMs = null;
      return {
        status: 'unchanged',
        diffScore: diffVsCommitted.combinedDelta,
        pixelDelta: diffVsCommitted.pixelDelta,
        histogramDelta: diffVsCommitted.histogramDelta,
        settledForMs: 0,
      };
    }

    if (this.changeStartedAtMs === null) {
      this.changeStartedAtMs = nowMs;
    }

    // Commit if continuous live-typing exceeds maxPendingDurationMs so code updates keep arriving.
    const totalPendingMs = Math.max(0, nowMs - this.changeStartedAtMs);
    if (
      this.config.maxPendingDurationMs > 0 &&
      totalPendingMs >= this.config.maxPendingDurationMs
    ) {
      this.lastCommitted = grayscale.slice();
      this.pendingCandidate = null;
      this.pendingSinceMs = null;
      this.changeStartedAtMs = null;
      return {
        status: 'locked',
        diffScore: diffVsCommitted.combinedDelta,
        pixelDelta: diffVsCommitted.pixelDelta,
        histogramDelta: diffVsCommitted.histogramDelta,
        settledForMs: totalPendingMs,
      };
    }

    // Changed from committed: verify visual stability before committing.
    const stabilityThreshold = this.config.diffThreshold * this.config.stabilityRatio;
    const shouldStartNewCandidate =
      this.pendingCandidate === null ||
      this.pendingSinceMs === null ||
      computeFrameDiff(this.pendingCandidate, grayscale).combinedDelta >= stabilityThreshold;

    if (shouldStartNewCandidate) {
      this.pendingCandidate = grayscale.slice();
      this.pendingSinceMs = nowMs;
      return {
        status: 'settling',
        diffScore: diffVsCommitted.combinedDelta,
        pixelDelta: diffVsCommitted.pixelDelta,
        histogramDelta: diffVsCommitted.histogramDelta,
        settledForMs: 0,
      };
    }

    const settledForMs = Math.max(0, nowMs - (this.pendingSinceMs as number));
    if (settledForMs >= this.config.settleDurationMs) {
      this.lastCommitted = grayscale.slice();
      this.pendingCandidate = null;
      this.pendingSinceMs = null;
      this.changeStartedAtMs = null;
      return {
        status: 'locked',
        diffScore: diffVsCommitted.combinedDelta,
        pixelDelta: diffVsCommitted.pixelDelta,
        histogramDelta: diffVsCommitted.histogramDelta,
        settledForMs,
      };
    }

    return {
      status: 'settling',
      diffScore: diffVsCommitted.combinedDelta,
      pixelDelta: diffVsCommitted.pixelDelta,
      histogramDelta: diffVsCommitted.histogramDelta,
      settledForMs,
    };
  }
}
