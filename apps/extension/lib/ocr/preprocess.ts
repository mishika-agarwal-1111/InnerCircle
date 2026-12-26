export interface PreprocessOptions {
  enableDarkModeInversion?: boolean;
  contrastStretch?: boolean;
}

export interface PreprocessResult {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  meanLuminance: number;
  darkModeInverted: boolean;
  contrastStretched: boolean;
}

const DARK_MODE_LUMINANCE_THRESHOLD = 115;

/**
 * Pure RGBA preprocessing pipeline for OCR accuracy on video frames.
 * - Converts RGB to Rec.709 grayscale luminance.
 * - Inverts dark-mode frames (IDE / dark slides) when mean luminance < 115.
 * - Applies 2nd–98th percentile linear contrast stretching via a 256-bin histogram.
 */
export function preprocessRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: PreprocessOptions,
): PreprocessResult {
  const safeWidth = Math.max(0, Math.floor(width));
  const safeHeight = Math.max(0, Math.floor(height));
  const expectedPixels = safeWidth * safeHeight;
  const availablePixels = Math.floor(rgba.length / 4);
  const pixelCount = Math.min(expectedPixels, availablePixels);

  const output = new Uint8ClampedArray(expectedPixels * 4);

  if (pixelCount === 0) {
    return {
      data: output,
      width: safeWidth,
      height: safeHeight,
      meanLuminance: 0,
      darkModeInverted: false,
      contrastStretched: false,
    };
  }

  const luminance = new Float32Array(pixelCount);
  let sum = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const offset = i * 4;
    const lum = 0.2126 * rgba[offset] + 0.7152 * rgba[offset + 1] + 0.0722 * rgba[offset + 2];
    luminance[i] = lum;
    sum += lum;
  }

  const meanLuminance = sum / pixelCount;
  const shouldInvert = options?.enableDarkModeInversion !== false && meanLuminance < DARK_MODE_LUMINANCE_THRESHOLD;

  if (shouldInvert) {
    for (let i = 0; i < pixelCount; i += 1) {
      luminance[i] = 255 - luminance[i];
    }
  }

  let contrastStretched = false;
  if (options?.contrastStretch !== false) {
    const histogram = new Uint32Array(256);
    for (let i = 0; i < pixelCount; i += 1) {
      const bin = Math.max(0, Math.min(255, Math.round(luminance[i])));
      histogram[bin] += 1;
    }

    const lowTarget = pixelCount * 0.02;
    const highTarget = pixelCount * 0.98;
    let cumulative = 0;
    let p2 = 0;
    let p98 = 255;
    let foundLow = false;

    for (let bin = 0; bin < 256; bin += 1) {
      cumulative += histogram[bin];
      if (!foundLow && cumulative >= lowTarget) {
        p2 = bin;
        foundLow = true;
      }
      if (cumulative >= highTarget) {
        p98 = bin;
        break;
      }
    }

    if (p98 > p2) {
      const range = p98 - p2;
      for (let i = 0; i < pixelCount; i += 1) {
        const stretched = ((luminance[i] - p2) * 255) / range;
        luminance[i] = stretched < 0 ? 0 : stretched > 255 ? 255 : stretched;
      }
      contrastStretched = true;
    }
  }

  for (let i = 0; i < pixelCount; i += 1) {
    const gray = Math.max(0, Math.min(255, Math.round(luminance[i])));
    const offset = i * 4;
    output[offset] = gray;
    output[offset + 1] = gray;
    output[offset + 2] = gray;
    output[offset + 3] = 255;
  }

  // Ensure any trailing pixels when rgba was shorter than width*height stay opaque black
  for (let i = pixelCount; i < expectedPixels; i += 1) {
    output[i * 4 + 3] = 255;
  }

  return {
    data: output,
    width: safeWidth,
    height: safeHeight,
    meanLuminance,
    darkModeInverted: shouldInvert,
    contrastStretched,
  };
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image data URL for OCR preprocessing.'));
    img.src = dataUrl;
  });
}

/**
 * Browser helper that decodes a data URL onto a canvas, runs `preprocessRgba`,
 * and returns the preprocessed PNG data URL along with luminance metadata.
 */
export async function preprocessDataUrl(
  dataUrl: string,
  options?: PreprocessOptions,
): Promise<{
  dataUrl: string;
  darkModeInverted: boolean;
  meanLuminance: number;
  width: number;
  height: number;
}> {
  if (typeof document === 'undefined') {
    throw new Error('preprocessDataUrl requires a browser DOM environment.');
  }

  const img = await loadImageElement(dataUrl);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for OCR preprocessing.');
  }

  ctx.drawImage(img, 0, 0, width, height);
  const sourceImageData = ctx.getImageData(0, 0, width, height);
  const result = preprocessRgba(sourceImageData.data, width, height, options);

  const outputImageData = ctx.createImageData(result.width, result.height);
  outputImageData.data.set(result.data);
  ctx.putImageData(outputImageData, 0, 0);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    darkModeInverted: result.darkModeInverted,
    meanLuminance: result.meanLuminance,
    width: result.width,
    height: result.height,
  };
}
