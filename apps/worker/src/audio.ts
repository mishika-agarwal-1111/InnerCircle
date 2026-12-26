import type {
  AudioNoteSegment,
  TranscribeRequest,
  TranscribeResponse,
} from './cache';

export const WHISPER_MODEL = '@cf/openai/whisper-large-v3-turbo' as const;
export const SARVAM_MODEL = 'saarika:v2' as const;

export interface SttEnv {
  AI: Ai;
  SARVAM_API_KEY?: string;
}

export interface SttProvider {
  readonly name: 'cloudflare-whisper' | 'sarvam-ai';
  readonly model: string;
  transcribe(req: TranscribeRequest, env: SttEnv): Promise<TranscribeResponse>;
}

function stripDataUrlPrefix(input: string): string {
  const commaIdx = input.indexOf(',');
  if (input.startsWith('data:') && commaIdx !== -1) {
    return input.slice(commaIdx + 1).trim();
  }
  return input.trim();
}

export function base64ToBytes(b64: string): Uint8Array {
  const cleaned = stripDataUrlPrefix(b64).replace(/\s+/g, '');
  if (!cleaned) return new Uint8Array(0);
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Splits base64-encoded audio on exact 3-byte boundaries so every emitted
 * chunk is valid standalone base64 without mid-quantum padding artifacts.
 */
export function chunkBase64Audio(base64: string, maxChunkBytes = 2_400_000): string[] {
  const cleaned = stripDataUrlPrefix(base64).replace(/\s+/g, '');
  if (!cleaned) return [];

  const alignedMax = Math.max(3, Math.floor(maxChunkBytes / 3) * 3);
  const bytes = base64ToBytes(cleaned);
  if (bytes.length <= alignedMax) {
    return [bytesToBase64(bytes)];
  }

  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += alignedMax) {
    chunks.push(bytesToBase64(bytes.subarray(offset, Math.min(offset + alignedMax, bytes.length))));
  }
  return chunks;
}

function parseVttTimestamp(ts: string): number {
  const parts = ts.trim().replace(',', '.').split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(parts[0]) || 0;
}

function parseVttSegments(
  vtt: string,
  offsetSec: number,
  language: string,
  provider: 'cloudflare-whisper' | 'sarvam-ai',
): AudioNoteSegment[] {
  const segments: AudioNoteSegment[] = [];
  const blocks = vtt.replace(/\r\n/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;
    const [rawStart, rawEnd] = lines[arrowIdx].split('-->').map((s) => s.trim().split(' ')[0]);
    const text = lines.slice(arrowIdx + 1).join(' ').trim();
    if (!text) continue;
    const startSec = offsetSec + parseVttTimestamp(rawStart);
    const endSec = Math.max(startSec, offsetSec + parseVttTimestamp(rawEnd));
    segments.push({ startSec, endSec, text, language, provider });
  }
  return segments;
}

interface WhisperRawOutput {
  text?: string;
  vtt?: string;
  segments?: Array<{
    start?: number;
    end?: number;
    text?: string;
  }>;
  transcription_info?: {
    language?: string;
    duration?: number;
  };
}

export const CloudflareWhisperProvider: SttProvider = {
  name: 'cloudflare-whisper',
  model: WHISPER_MODEL,

  async transcribe(req: TranscribeRequest, env: SttEnv): Promise<TranscribeResponse> {
    const chunks = chunkBase64Audio(req.audioBase64);
    if (chunks.length === 0) {
      throw new Error('audioBase64 is empty or invalid.');
    }

    const language =
      req.languageHint && req.languageHint !== 'auto' ? req.languageHint : undefined;
    const allSegments: AudioNoteSegment[] = [];
    const textParts: string[] = [];
    let detectedLanguage = language ?? 'auto';
    let currentOffset = req.startSec;
    const estimatedChunkDuration =
      req.durationSec && req.durationSec > 0 ? req.durationSec / chunks.length : 30;

    for (const chunkB64 of chunks) {
      const output = (await env.AI.run(WHISPER_MODEL, {
        audio: chunkB64,
        task: 'transcribe',
        ...(language ? { language } : {}),
      })) as WhisperRawOutput;

      const chunkLang = output.transcription_info?.language || detectedLanguage;
      if (chunkLang && chunkLang !== 'auto') {
        detectedLanguage = chunkLang;
      }

      let chunkEnd = currentOffset;
      if (Array.isArray(output.segments) && output.segments.length > 0) {
        for (const seg of output.segments) {
          const segText = seg.text?.trim() ?? '';
          if (!segText) continue;
          const startSec = currentOffset + (typeof seg.start === 'number' ? seg.start : 0);
          const endSec = Math.max(
            startSec,
            currentOffset + (typeof seg.end === 'number' ? seg.end : seg.start ?? 0),
          );
          allSegments.push({
            startSec,
            endSec,
            text: segText,
            language: chunkLang,
            provider: 'cloudflare-whisper',
          });
          if (endSec > chunkEnd) chunkEnd = endSec;
        }
      } else if (typeof output.vtt === 'string' && output.vtt.trim()) {
        const parsed = parseVttSegments(output.vtt, currentOffset, chunkLang, 'cloudflare-whisper');
        for (const seg of parsed) {
          allSegments.push(seg);
          if (seg.endSec > chunkEnd) chunkEnd = seg.endSec;
        }
      } else if (typeof output.text === 'string' && output.text.trim()) {
        const fallbackEnd =
          currentOffset + (output.transcription_info?.duration ?? estimatedChunkDuration);
        allSegments.push({
          startSec: currentOffset,
          endSec: fallbackEnd,
          text: output.text.trim(),
          language: chunkLang,
          provider: 'cloudflare-whisper',
        });
        chunkEnd = fallbackEnd;
      }

      const chunkText = output.text?.trim();
      if (chunkText) {
        textParts.push(chunkText);
      }

      const reportedDuration = output.transcription_info?.duration;
      currentOffset =
        typeof reportedDuration === 'number' && reportedDuration > 0
          ? currentOffset + reportedDuration
          : Math.max(chunkEnd, currentOffset + estimatedChunkDuration);
    }

    const fullText =
      textParts.join(' ').trim() ||
      allSegments
        .map((s) => s.text)
        .join(' ')
        .trim();

    return {
      audioHash: req.audioHash,
      segments: allSegments,
      fullText,
      language: detectedLanguage,
      provider: 'cloudflare-whisper',
      cached: false,
      chunksProcessed: chunks.length,
    };
  },
};

interface SarvamApiResponse {
  transcript?: string;
  language_code?: string;
  timestamps?: {
    words?: string[];
    start_time_seconds?: number[];
    end_time_seconds?: number[];
  };
}

function mapSarvamLanguageCode(hint?: 'auto' | 'hi' | 'en'): string {
  if (hint === 'hi') return 'hi-IN';
  if (hint === 'en') return 'en-IN';
  return 'unknown';
}

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  return 'webm';
}

export const SarvamSttProvider: SttProvider = {
  name: 'sarvam-ai',
  model: SARVAM_MODEL,

  async transcribe(req: TranscribeRequest, env: SttEnv): Promise<TranscribeResponse> {
    const apiKey = env.SARVAM_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('SARVAM_API_KEY is not configured.');
    }

    const chunks = chunkBase64Audio(req.audioBase64);
    if (chunks.length === 0) {
      throw new Error('audioBase64 is empty or invalid.');
    }

    const mimeType = req.mimeType?.trim() || 'audio/webm';
    const ext = extensionForMime(mimeType);
    const languageCode = mapSarvamLanguageCode(req.languageHint);
    const estimatedChunkDuration =
      req.durationSec && req.durationSec > 0 ? req.durationSec / chunks.length : 30;

    const allSegments: AudioNoteSegment[] = [];
    const textParts: string[] = [];
    let detectedLanguage = languageCode === 'unknown' ? 'hi-IN' : languageCode;
    let currentOffset = req.startSec;

    for (let i = 0; i < chunks.length; i += 1) {
      const bytes = base64ToBytes(chunks[i]);
      const formData = new FormData();
      const blob = new Blob([bytes as BlobPart], { type: mimeType });
      formData.append('file', blob, `chunk-${i}.${ext}`);
      formData.append('model', SARVAM_MODEL);
      formData.append('language_code', languageCode);

      const response = await fetch('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        headers: {
          'api-subscription-key': apiKey,
        },
        body: formData,
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(
          `Sarvam AI STT failed (${response.status} ${response.statusText})${detail ? `: ${detail.slice(0, 240)}` : ''}`,
        );
      }

      const data = (await response.json()) as SarvamApiResponse;
      if (data.language_code) {
        detectedLanguage = data.language_code;
      }

      const transcript = data.transcript?.trim() ?? '';
      if (transcript) {
        textParts.push(transcript);
        const endTimes = data.timestamps?.end_time_seconds;
        const duration =
          endTimes && endTimes.length > 0
            ? Math.max(1, endTimes[endTimes.length - 1])
            : estimatedChunkDuration;
        allSegments.push({
          startSec: currentOffset,
          endSec: currentOffset + duration,
          text: transcript,
          language: detectedLanguage,
          provider: 'sarvam-ai',
        });
        currentOffset += duration;
      } else {
        currentOffset += estimatedChunkDuration;
      }
    }

    return {
      audioHash: req.audioHash,
      segments: allSegments,
      fullText: textParts.join(' ').trim(),
      language: detectedLanguage,
      provider: 'sarvam-ai',
      cached: false,
      chunksProcessed: chunks.length,
    };
  },
};

export function selectSttProvider(env: { SARVAM_API_KEY?: string }): SttProvider {
  if (env.SARVAM_API_KEY?.trim()) {
    return SarvamSttProvider;
  }
  return CloudflareWhisperProvider;
}
