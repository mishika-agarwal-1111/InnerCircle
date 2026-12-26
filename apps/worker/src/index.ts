import { selectSttProvider } from './audio';
import {
  WorkerCache,
  computeSha256Hex,
  type HealthResponse,
  type TranscribeRequest,
  type TranscribeResponse,
  type VisionRequest,
  type VisionResponse,
} from './cache';
import { VISION_MODEL, analyzeFrameVision } from './vision';

export interface Env {
  AI: Ai;
  SARVAM_API_KEY?: string;
  DEFAULT_STT_PROVIDER?: string;
  VISION_MODEL?: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const defaultCache = new WorkerCache();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed = (await request.json()) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export async function handleWorkerRequest(
  request: Request,
  env: Env,
  _ctx?: ExecutionContext,
  cache: WorkerCache = defaultCache,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (request.method === 'GET' && path === '/api/health') {
    const stt = selectSttProvider(env);
    const cacheStats = cache.stats();
    const health: HealthResponse = {
      ok: true,
      service: 'framenote-worker',
      visionModel: env.VISION_MODEL?.trim() || VISION_MODEL,
      sttProvider: stt.name,
      sttModel: stt.model,
      cacheEntries: cacheStats.memoryEntries,
      fixtureCacheEntries: cacheStats.fixtureEntries,
      timestamp: new Date().toISOString(),
    };
    return jsonResponse(health, 200);
  }

  if (request.method === 'POST' && path === '/api/vision') {
    const body = await readJsonBody(request);
    if (!body) {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const providedHash = typeof body.frameHash === 'string' ? body.frameHash.trim() : '';
    if (!imageBase64 && !providedHash) {
      return jsonResponse({ error: 'Either imageBase64 or frameHash is required.' }, 400);
    }

    const bypassCache = body.bypassCache === true;
    const frameHash = providedHash || (await computeSha256Hex(imageBase64));

    if (!bypassCache || !imageBase64) {
      const cached = await cache.get<VisionResponse>('vision', frameHash);
      if (cached) {
        return jsonResponse({ ...cached.value, frameHash, cached: true }, 200);
      }
    }

    if (!imageBase64) {
      return jsonResponse(
        { error: 'Cache miss for frameHash; imageBase64 is required to run vision analysis.' },
        400,
      );
    }

    const visionReq: VisionRequest = {
      imageBase64,
      mimeType: typeof body.mimeType === 'string' && body.mimeType.trim() ? body.mimeType.trim() : 'image/png',
      frameHash,
      timestampSec: typeof body.timestampSec === 'number' ? body.timestampSec : undefined,
      rawOcrText: typeof body.rawOcrText === 'string' ? body.rawOcrText : undefined,
      ocrConfidence: typeof body.ocrConfidence === 'number' ? body.ocrConfidence : undefined,
      bypassCache,
    };

    try {
      const result = await analyzeFrameVision(visionReq, env);
      await cache.set('vision', frameHash, result);
      return jsonResponse(result, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Vision analysis failed.';
      return jsonResponse({ error: 'Vision analysis failed.', detail: message }, 502);
    }
  }

  if (request.method === 'POST' && path === '/api/transcribe') {
    const body = await readJsonBody(request);
    if (!body) {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const providedHash = typeof body.audioHash === 'string' ? body.audioHash.trim() : '';
    if (!audioBase64 && !providedHash) {
      return jsonResponse({ error: 'Either audioBase64 or audioHash is required.' }, 400);
    }

    const audioHash = providedHash || (await computeSha256Hex(audioBase64));
    const cached = await cache.get<TranscribeResponse>('audio', audioHash);
    if (cached) {
      return jsonResponse({ ...cached.value, audioHash, cached: true }, 200);
    }

    if (!audioBase64) {
      return jsonResponse(
        { error: 'Cache miss for audioHash; audioBase64 is required to run transcription.' },
        400,
      );
    }

    const hintRaw = body.languageHint;
    const languageHint: 'auto' | 'hi' | 'en' =
      hintRaw === 'hi' || hintRaw === 'en' ? hintRaw : 'auto';

    const transcribeReq: TranscribeRequest = {
      audioBase64,
      mimeType: typeof body.mimeType === 'string' && body.mimeType.trim() ? body.mimeType.trim() : 'audio/webm',
      audioHash,
      startSec: typeof body.startSec === 'number' && Number.isFinite(body.startSec) ? body.startSec : 0,
      durationSec:
        typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
          ? body.durationSec
          : undefined,
      languageHint,
    };

    try {
      const provider = selectSttProvider(env);
      const result = await provider.transcribe(transcribeReq, env);
      await cache.set('audio', audioHash, result);
      return jsonResponse(result, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Transcription failed.';
      return jsonResponse({ error: 'Transcription failed.', detail: message }, 502);
    }
  }

  return jsonResponse({ error: `Route not found: ${request.method} ${path}` }, 404);
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handleWorkerRequest(request, env, ctx);
  },
};
