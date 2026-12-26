export type ProvenanceSource = 'local-ocr' | 'vision-ai' | 'edited';

export type FrameContentCategory = 'code' | 'math' | 'slide' | 'diagram' | 'mixed';

export type CaptureSource = 'youtube-tab' | 'local-mp4' | 'demo-fixture';

export interface VideoRect {
  x: number;
  y: number;
  width: number;
  height: number;
  devicePixelRatio: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface VideoState {
  url: string;
  title: string;
  currentTime: number;
  duration: number;
  paused: boolean;
  ended?: boolean;
  rect: VideoRect | null;
  source: CaptureSource;
}

export interface CodeSnippet {
  language: string;
  code: string;
}

export interface AudioNoteSegment {
  startSec: number;
  endSec: number;
  text: string;
  language?: string;
  provider: 'cloudflare-whisper' | 'sarvam-ai' | 'demo-fixture';
}

export interface StudyCard {
  id: string;
  sessionId: string;
  timestampSec: number;
  capturedAt: number;
  frameHash: string;
  imageKey: string;
  thumbnailDataUrl: string;
  provenance: ProvenanceSource;
  category: FrameContentCategory;
  ocrConfidence: number;
  needsVisionReview: boolean;
  visionStatus: 'idle' | 'loading' | 'done' | 'error';
  visionError?: string;
  title: string;
  markdown: string;
  codeBlocks: CodeSnippet[];
  latexBlocks: string[];
  audioNotes: AudioNoteSegment[];
  rawOcrText: string;
  darkModeInverted: boolean;
}

export interface StudySession {
  id: string;
  title: string;
  source: CaptureSource;
  sourceUrl?: string;
  createdAt: number;
  updatedAt: number;
  cards: StudyCard[];
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface FrameNoteSettings {
  workerBaseUrl: string;
  captureIntervalMs: number;
  diffThreshold: number;
  settleDurationMs: number;
  visionConfidenceThreshold: number;
  autoEscalateVision: boolean;
  enableDarkModePreprocess: boolean;
  demoMode: boolean;
  audioLanguageHint: 'auto' | 'hi' | 'en';
  theme: ThemePreference;
}

const envWorkerUrl =
  typeof import.meta !== 'undefined' &&
  typeof (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WORKER_URL === 'string'
    ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env!.VITE_WORKER_URL!.trim()
    : '';

export const DEFAULT_SETTINGS: FrameNoteSettings = {
  workerBaseUrl: envWorkerUrl || 'http://127.0.0.1:8787',
  captureIntervalMs: 900,
  diffThreshold: 0.03,
  settleDurationMs: 1600,
  visionConfidenceThreshold: 65,
  autoEscalateVision: true,
  enableDarkModePreprocess: true,
  demoMode: false,
  audioLanguageHint: 'auto',
  theme: 'system',
};

export interface VisionRequest {
  imageBase64: string;
  mimeType: string;
  frameHash: string;
  timestampSec?: number;
  rawOcrText?: string;
  ocrConfidence?: number;
  bypassCache?: boolean;
}

export interface VisionResponse {
  frameHash: string;
  title: string;
  category: FrameContentCategory;
  markdown: string;
  codeBlocks: CodeSnippet[];
  latexBlocks: string[];
  confidence: number;
  cached: boolean;
  model: string;
  source: 'cloudflare-ai' | 'demo-fixture';
}

export interface TranscribeRequest {
  audioBase64: string;
  mimeType: string;
  audioHash: string;
  startSec: number;
  durationSec?: number;
  languageHint?: 'auto' | 'hi' | 'en';
}

export interface TranscribeResponse {
  audioHash: string;
  segments: AudioNoteSegment[];
  fullText: string;
  language: string;
  provider: 'cloudflare-whisper' | 'sarvam-ai' | 'demo-fixture';
  cached: boolean;
  chunksProcessed: number;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  visionModel: string;
  sttProvider: 'cloudflare-whisper' | 'sarvam-ai';
  sttModel: string;
  cacheEntries: number;
  fixtureCacheEntries: number;
  timestamp: string;
}

export interface OffscreenProcessResult {
  status: 'unchanged' | 'settling' | 'locked';
  diffScore: number;
  croppedDataUrl?: string;
  thumbnailDataUrl?: string;
  frameHash?: string;
  width?: number;
  height?: number;
}

export interface CaptureStatus {
  capturing: boolean;
  activeTabId: number | null;
  sessionId: string | null;
  videoState: VideoState | null;
  lastDiffScore: number;
  state: 'idle' | 'watching' | 'settling' | 'capturing';
  stopReason?: string;
}

export type ExtensionMessage =
  | { type: 'GET_VIDEO_STATE' }
  | { type: 'SEEK_VIDEO'; timeSec: number }
  | {
      type: 'OFFSCREEN_PROCESS_FRAME';
      dataUrl: string;
      rect: VideoRect;
      diffThreshold: number;
      settleDurationMs: number;
      force?: boolean;
      timestampSec: number;
    }
  | { type: 'OFFSCREEN_RESET_DEDUP' }
  | { type: 'CAPTURE_START'; sessionId: string; tabId?: number }
  | { type: 'CAPTURE_STOP' }
  | { type: 'CAPTURE_SNAP_NOW'; sessionId?: string }
  | { type: 'CAPTURE_STATUS_GET' }
  | { type: 'SEEK_ACTIVE_TAB'; timeSec: number; tabId?: number }
  | {
      type: 'KEYFRAME_CAPTURED';
      sessionId: string;
      timestampSec: number;
      capturedAt: number;
      frameHash: string;
      croppedDataUrl: string;
      thumbnailDataUrl: string;
      width: number;
      height: number;
      diffScore: number;
      source: CaptureSource;
      videoTitle: string;
      videoUrl: string;
    }
  | { type: 'CAPTURE_TICK'; status: CaptureStatus };

export interface ExtensionMessageResponseMap {
  GET_VIDEO_STATE: VideoState | null;
  SEEK_VIDEO: { ok: boolean; currentTime?: number };
  OFFSCREEN_PROCESS_FRAME: OffscreenProcessResult;
  OFFSCREEN_RESET_DEDUP: { ok: boolean };
  CAPTURE_START: { ok: boolean; status: CaptureStatus; error?: string };
  CAPTURE_STOP: { ok: boolean; status: CaptureStatus };
  CAPTURE_SNAP_NOW: { ok: boolean; result?: OffscreenProcessResult; error?: string };
  CAPTURE_STATUS_GET: CaptureStatus;
  SEEK_ACTIVE_TAB: { ok: boolean; currentTime?: number };
  KEYFRAME_CAPTURED: { ok: boolean };
  CAPTURE_TICK: { ok: boolean };
}
