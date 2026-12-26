import type {
  ExtensionMessage,
  OffscreenProcessResult,
  VideoRect,
} from '../../lib/types';
import {
  DEFAULT_DEDUP_CONFIG,
  FrameDeduplicator,
  downsampleToGrayscale,
} from './dedup';

const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 90;
const FULL_JPEG_QUALITY = 0.88;
const THUMB_MAX_WIDTH = 320;
const THUMB_JPEG_QUALITY = 0.72;

const deduplicator = new FrameDeduplicator();

const cropCanvas = document.createElement('canvas');
const cropCtx = cropCanvas.getContext('2d', { willReadFrequently: false });

const sampleCanvas = document.createElement('canvas');
sampleCanvas.width = SAMPLE_WIDTH;
sampleCanvas.height = SAMPLE_HEIGHT;
const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

const thumbCanvas = document.createElement('canvas');
const thumbCtx = thumbCanvas.getContext('2d', { willReadFrequently: false });

let processQueue: Promise<unknown> = Promise.resolve();

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

interface DecodedFrame {
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  dispose: () => void;
}

async function decodeDataUrl(dataUrl: string): Promise<DecodedFrame> {
  if (typeof createImageBitmap === 'function') {
    try {
      const response = await fetch(dataUrl);
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        dispose: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement decoding below.
    }
  }

  return new Promise<DecodedFrame>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        dispose: () => {
          img.src = '';
        },
      });
    };
    img.onerror = () => reject(new Error('Failed to decode captured frame data URL'));
    img.src = dataUrl;
  });
}

function computeCropRegion(
  imgWidth: number,
  imgHeight: number,
  rect: VideoRect | null | undefined,
): { sx: number; sy: number; sw: number; sh: number } {
  if (
    !rect ||
    !Number.isFinite(rect.viewportWidth) ||
    !Number.isFinite(rect.viewportHeight) ||
    rect.viewportWidth <= 0 ||
    rect.viewportHeight <= 0 ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return { sx: 0, sy: 0, sw: imgWidth, sh: imgHeight };
  }

  const scaleX = imgWidth / rect.viewportWidth;
  const scaleY = imgHeight / rect.viewportHeight;

  const left = clamp(Math.round(rect.x * scaleX), 0, imgWidth);
  const top = clamp(Math.round(rect.y * scaleY), 0, imgHeight);
  const right = clamp(Math.round((rect.x + rect.width) * scaleX), 0, imgWidth);
  const bottom = clamp(Math.round((rect.y + rect.height) * scaleY), 0, imgHeight);

  const sw = right - left;
  const sh = bottom - top;

  if (sw < 8 || sh < 8) {
    return { sx: 0, sy: 0, sw: imgWidth, sh: imgHeight };
  }

  return { sx: left, sy: top, sw, sh };
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const view = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < view.length; i++) {
    hex += view[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function renderThumbnailDataUrl(srcWidth: number, srcHeight: number): string {
  if (!thumbCtx) {
    throw new Error('Offscreen thumbnail canvas context unavailable');
  }

  const targetWidth = Math.min(THUMB_MAX_WIDTH, srcWidth);
  const scale = targetWidth / srcWidth;
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  thumbCanvas.width = targetWidth;
  thumbCanvas.height = targetHeight;
  thumbCtx.drawImage(cropCanvas, 0, 0, srcWidth, srcHeight, 0, 0, targetWidth, targetHeight);
  return thumbCanvas.toDataURL('image/jpeg', THUMB_JPEG_QUALITY);
}

async function processFrame(
  msg: Extract<ExtensionMessage, { type: 'OFFSCREEN_PROCESS_FRAME' }>,
): Promise<OffscreenProcessResult> {
  if (!cropCtx || !sampleCtx) {
    throw new Error('Offscreen canvas 2D contexts unavailable');
  }

  const frame = await decodeDataUrl(msg.dataUrl);
  try {
    if (frame.width <= 0 || frame.height <= 0) {
      throw new Error('Decoded frame has invalid dimensions');
    }

    const { sx, sy, sw, sh } = computeCropRegion(frame.width, frame.height, msg.rect);

    cropCanvas.width = sw;
    cropCanvas.height = sh;
    cropCtx.drawImage(frame.source, sx, sy, sw, sh, 0, 0, sw, sh);

    sampleCtx.drawImage(cropCanvas, 0, 0, sw, sh, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const sampleImageData = sampleCtx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const grayscale = downsampleToGrayscale(
      sampleImageData.data,
      SAMPLE_WIDTH,
      SAMPLE_HEIGHT,
      SAMPLE_WIDTH,
      SAMPLE_HEIGHT,
    );

    deduplicator.updateConfig({
      diffThreshold: msg.diffThreshold,
      settleDurationMs: msg.settleDurationMs,
    });

    const decision = deduplicator.evaluate({
      grayscale,
      nowMs: Date.now(),
      forceSnap: Boolean(msg.force),
    });

    if (decision.status !== 'locked') {
      return {
        status: decision.status,
        diffScore: decision.diffScore,
      };
    }

    const croppedDataUrl = cropCanvas.toDataURL('image/jpeg', FULL_JPEG_QUALITY);
    const thumbnailDataUrl = renderThumbnailDataUrl(sw, sh);
    const frameHash = await sha256Hex(dataUrlToBytes(croppedDataUrl));

    return {
      status: 'locked',
      diffScore: decision.diffScore,
      croppedDataUrl,
      thumbnailDataUrl,
      frameHash,
      width: sw,
      height: sh,
    };
  } finally {
    frame.dispose();
  }
}

function enqueueProcessFrame(
  msg: Extract<ExtensionMessage, { type: 'OFFSCREEN_PROCESS_FRAME' }>,
): Promise<OffscreenProcessResult> {
  const next = processQueue.then(
    () => processFrame(msg),
    () => processFrame(msg),
  );
  processQueue = next.catch(() => undefined);
  return next;
}

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage | undefined,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void,
  ) => {
    if (!message || typeof message !== 'object' || !('type' in message)) {
      return false;
    }

    if (message.type === 'OFFSCREEN_RESET_DEDUP') {
      deduplicator.reset();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'OFFSCREEN_PROCESS_FRAME') {
      enqueueProcessFrame(message)
        .then((result) => sendResponse(result))
        .catch(() => {
          sendResponse({
            status: 'unchanged',
            diffScore: 0,
          } satisfies OffscreenProcessResult);
        });
      return true;
    }

    return false;
  },
);
