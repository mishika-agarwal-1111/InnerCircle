import { createWorker, OEM, type Page, type Worker, type WorkerOptions } from 'tesseract.js';
import { scoreAndStructureOcr, type OcrClassification, type OcrWord } from './confidence';
import { preprocessDataUrl } from './preprocess';

export interface RunLocalOcrOptions {
  enableDarkModeInversion?: boolean;
  confidenceThreshold?: number;
}

export type LocalOcrOutput = OcrClassification & {
  darkModeInverted: boolean;
  meanLuminance: number;
};

let workerPromise: Promise<Worker> | null = null;

function buildWorkerOptions(): Partial<WorkerOptions> {
  const hasChromeRuntime =
    typeof chrome !== 'undefined' && typeof chrome.runtime?.getURL === 'function';

  if (hasChromeRuntime) {
    return {
      workerPath: chrome.runtime.getURL('/tesseract/worker.min.js'),
      // Specify explicit .wasm.js bundle because tesseract.js v7 getCore() picks
      // tesseract-core-relaxedsimd-lstm.wasm.js on modern Chrome when given a directory,
      // while public/tesseract/ ships tesseract-core-simd-lstm.wasm.js.
      corePath: chrome.runtime.getURL('/tesseract/tesseract-core-simd-lstm.wasm.js'),
      langPath: chrome.runtime.getURL('/tesseract/'),
      workerBlobURL: false,
      gzip: true,
    };
  }

  return {
    gzip: true,
  };
}

async function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createWorker('eng', OEM.LSTM_ONLY, buildWorkerOptions()).catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

function extractWordsFromPage(data: Page): OcrWord[] {
  const words: OcrWord[] = [];

  if (Array.isArray(data.blocks)) {
    for (const block of data.blocks) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const line of paragraph.lines ?? []) {
          for (const word of line.words ?? []) {
            if (typeof word.text === 'string' && word.text.trim().length > 0) {
              words.push({
                text: word.text,
                confidence: Number.isFinite(word.confidence) ? word.confidence : 0,
              });
            }
          }
        }
      }
    }
  }

  // Defensive fallback for legacy flat `data.words` shapes.
  if (words.length === 0) {
    const legacyWords = (data as unknown as { words?: Array<{ text?: string; confidence?: number }> }).words;
    if (Array.isArray(legacyWords)) {
      for (const word of legacyWords) {
        if (typeof word.text === 'string' && word.text.trim().length > 0) {
          words.push({
            text: word.text,
            confidence: typeof word.confidence === 'number' && Number.isFinite(word.confidence) ? word.confidence : 0,
          });
        }
      }
    }
  }

  return words;
}

/**
 * Runs local CSP-safe Tesseract.js v7 OCR on a frame image data URL,
 * applying grayscale/dark-mode/contrast preprocessing and structured scoring.
 */
export async function runLocalOcr(
  imageDataUrl: string,
  options?: RunLocalOcrOptions,
): Promise<LocalOcrOutput> {
  const preprocessed = await preprocessDataUrl(imageDataUrl, {
    enableDarkModeInversion: options?.enableDarkModeInversion ?? true,
    contrastStretch: true,
  });

  const worker = await getOcrWorker();
  // Tesseract.js v7 defaults output.blocks to false, so request it explicitly for word confidences.
  const result = await worker.recognize(preprocessed.dataUrl, {}, { text: true, blocks: true });
  const rawText = result.data.text ?? '';
  const words = extractWordsFromPage(result.data);
  const classification = scoreAndStructureOcr(rawText, words, options?.confidenceThreshold ?? 65);

  return {
    ...classification,
    darkModeInverted: preprocessed.darkModeInverted,
    meanLuminance: preprocessed.meanLuminance,
  };
}

/**
 * Terminates the lazily initialized Tesseract worker, if running.
 */
export async function terminateOcrWorker(): Promise<void> {
  const pending = workerPromise;
  workerPromise = null;
  if (!pending) {
    return;
  }

  try {
    const worker = await pending;
    await worker.terminate();
  } catch {
    // Ignore errors when terminating a worker that failed initialization.
  }
}
