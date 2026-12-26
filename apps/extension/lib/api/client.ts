import type {
  FrameNoteSettings,
  HealthResponse,
  TranscribeRequest,
  TranscribeResponse,
  VisionRequest,
  VisionResponse,
} from '../types';
import { DEMO_AUDIO_FIXTURES, DEMO_VISION_FIXTURES } from './demo-fixtures';

const visionCache = new Map<string, VisionResponse>();
const audioCache = new Map<string, TranscribeResponse>();

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string; detail?: string };
    if (data.detail) return `${data.error || 'Worker error'}: ${data.detail}`;
    if (data.error) return data.error;
  } catch {
    // Ignore JSON parse errors and fall back to status text.
  }
  return `Worker request failed (${response.status} ${response.statusText})`;
}

/**
 * Escalates a lecture frame to Vision AI with demo-fixture, in-memory cache,
 * and graceful offline fallback handling.
 */
export async function analyzeFrameWithVision(
  req: VisionRequest,
  settings: FrameNoteSettings,
): Promise<VisionResponse> {
  if (settings.demoMode) {
    const fixture = DEMO_VISION_FIXTURES[req.frameHash];
    if (fixture) {
      return structuredClone({ ...fixture, cached: true });
    }
    return {
      frameHash: req.frameHash,
      title: 'Demo Vision Analysis (Offline Fixture)',
      category: req.rawOcrText?.includes('def ') || req.rawOcrText?.includes('for (') ? 'code' : 'slide',
      markdown: [
        '_Demo Mode fallback response — connect a live Cloudflare Worker to analyze arbitrary frames._',
        '',
        req.rawOcrText?.trim() || 'No local OCR hint was supplied for this frame.',
      ].join('\n'),
      codeBlocks: [],
      latexBlocks: [],
      confidence: 80,
      cached: true,
      model: '@cf/meta/llama-3.2-11b-vision-instruct',
      source: 'demo-fixture',
    };
  }

  if (!req.bypassCache) {
    const cached = visionCache.get(req.frameHash);
    if (cached) {
      return structuredClone({ ...cached, cached: true });
    }
  }

  const endpoint = `${normalizeBaseUrl(settings.workerBaseUrl)}/api/vision`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!response.ok) {
      throw new Error(await readErrorMessage(response));
    }

    const result = (await response.json()) as VisionResponse;
    visionCache.set(req.frameHash, structuredClone(result));
    return result;
  } catch (err) {
    const fixture = DEMO_VISION_FIXTURES[req.frameHash];
    if (fixture) {
      return structuredClone({ ...fixture, cached: true });
    }
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Unable to reach Vision API at ${endpoint}: ${reason}`);
  }
}

/**
 * Transcribes a lecture audio chunk via the configured Cloudflare Worker STT route
 * with demo-fixture, in-memory cache, and graceful offline fallback handling.
 */
export async function transcribeAudioChunk(
  req: TranscribeRequest,
  settings: FrameNoteSettings,
): Promise<TranscribeResponse> {
  if (settings.demoMode) {
    const fixture = DEMO_AUDIO_FIXTURES[req.audioHash];
    if (fixture) {
      return structuredClone({ ...fixture, cached: true });
    }
    const startSec = req.startSec;
    const endSec = req.startSec + (req.durationSec ?? 15);
    const placeholderText =
      'Demo Mode active: audio chunk matched no pre-seeded fixture. Disable Demo Mode with a live Worker for real STT.';
    return {
      audioHash: req.audioHash,
      segments: [
        {
          startSec,
          endSec,
          text: placeholderText,
          language: req.languageHint ?? 'auto',
          provider: 'demo-fixture',
        },
      ],
      fullText: placeholderText,
      language: req.languageHint ?? 'auto',
      provider: 'demo-fixture',
      cached: true,
      chunksProcessed: 1,
    };
  }

  const cached = audioCache.get(req.audioHash);
  if (cached) {
    return structuredClone({ ...cached, cached: true });
  }

  const endpoint = `${normalizeBaseUrl(settings.workerBaseUrl)}/api/transcribe`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!response.ok) {
      throw new Error(await readErrorMessage(response));
    }

    const result = (await response.json()) as TranscribeResponse;
    audioCache.set(req.audioHash, structuredClone(result));
    return result;
  } catch (err) {
    const fixture = DEMO_AUDIO_FIXTURES[req.audioHash];
    if (fixture) {
      return structuredClone({ ...fixture, cached: true });
    }
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Unable to reach Transcription API at ${endpoint}: ${reason}`);
  }
}

/**
 * Checks connectivity, active vision/STT models, and cache counts on the Worker.
 */
export async function checkWorkerHealth(workerBaseUrl: string): Promise<HealthResponse> {
  const endpoint = `${normalizeBaseUrl(workerBaseUrl)}/api/health`;
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }
  return (await response.json()) as HealthResponse;
}

/**
 * Clears in-memory extension client caches for Vision and Audio responses.
 */
export function clearClientCache(): void {
  visionCache.clear();
  audioCache.clear();
}
