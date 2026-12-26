import { createCaptureGate } from '../lib/capture-gate';
import {
  DEFAULT_SETTINGS,
  type CaptureStatus,
  type ExtensionMessage,
  type FrameNoteSettings,
  type OffscreenProcessResult,
  type VideoRect,
  type VideoState,
} from '../lib/types';

const SETTINGS_STORAGE_KEY = 'framenote_settings_v1';
const OFFSCREEN_DOCUMENT_PATH = 'offscreen.html';
const MIN_CAPTURE_INTERVAL_MS = 700;

const EMPTY_VIDEO_RECT: VideoRect = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  devicePixelRatio: 1,
  viewportWidth: 0,
  viewportHeight: 0,
};

// Ephemeral capture runtime state only (study sessions are never kept in SW RAM).
let captureTimer: ReturnType<typeof setInterval> | null = null;
let offscreenCreateInFlight: Promise<void> | null = null;

let capturing = false;
let activeTabId: number | null = null;
let activeWindowId: number | null = null;
let activeVideoIdentity: string | null = null;
let activeSessionId: string | null = null;
let lastVideoState: VideoState | null = null;
let lastDiffScore = 0;
let captureState: CaptureStatus['state'] = 'idle';
let lastStopReason: string | undefined;
let activeIntervalMs = DEFAULT_SETTINGS.captureIntervalMs;

function extractVideoIdentity(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const videoId = parsed.searchParams.get('v');
      if (videoId) return `yt:${videoId}`;
      const shortsMatch = parsed.pathname.match(/^\/shorts\/([^/?#]+)/);
      if (shortsMatch?.[1]) return `yt-short:${shortsMatch[1]}`;
      return `yt-page:${parsed.pathname}`;
    }
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return id ? `yt:${id}` : `yt-page:${parsed.pathname}`;
    }
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return null;
  }
}

function getCaptureStatus(): CaptureStatus {
  return {
    capturing,
    activeTabId,
    sessionId: activeSessionId,
    videoState: lastVideoState,
    lastDiffScore,
    state: captureState,
    stopReason: lastStopReason,
  };
}

function configureSidePanel(): void {
  chrome.sidePanel
    ?.setPanelBehavior?.({ openPanelOnActionClick: true })
    .catch(() => undefined);
}

async function loadRuntimeSettings(): Promise<FrameNoteSettings> {
  try {
    const stored = await chrome.storage.local.get(SETTINGS_STORAGE_KEY);
    const raw = stored?.[SETTINGS_STORAGE_KEY];
    if (raw && typeof raw === 'object') {
      return {
        ...DEFAULT_SETTINGS,
        ...(raw as Partial<FrameNoteSettings>),
      };
    }
  } catch {
    // Fall back to defaults if storage is unavailable.
  }
  return { ...DEFAULT_SETTINGS };
}

function safeBroadcast(message: ExtensionMessage): void {
  chrome.runtime.sendMessage(message).catch(() => undefined);
}

async function ensureOffscreenDocument(): Promise<void> {
  if (typeof chrome.runtime.getContexts === 'function') {
    const existing = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)],
    });
    if (existing.length > 0) {
      return;
    }
  }

  if (offscreenCreateInFlight) {
    return offscreenCreateInFlight;
  }

  offscreenCreateInFlight = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_DOCUMENT_PATH,
        reasons: [chrome.offscreen.Reason.DOM_SCRAPING],
        justification:
          'Crop captured lecture frames and run deterministic pixel-diff deduplication without CORS canvas tainting',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.toLowerCase().includes('single offscreen document')) {
        throw error;
      }
    }
  })().finally(() => {
    offscreenCreateInFlight = null;
  });

  return offscreenCreateInFlight;
}

async function resetOffscreenDedup(): Promise<void> {
  await ensureOffscreenDocument();
  await chrome.runtime.sendMessage({ type: 'OFFSCREEN_RESET_DEDUP' } satisfies ExtensionMessage);
}

async function resolveTab(explicitTabId?: number | null): Promise<chrome.tabs.Tab | null> {
  if (typeof explicitTabId === 'number') {
    try {
      return await chrome.tabs.get(explicitTabId);
    } catch {
      return null;
    }
  }

  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tabs[0] ?? null;
}

async function queryTabVideoState(tabId: number): Promise<VideoState | null> {
  const sendGetState = async (): Promise<VideoState | null> => {
    const response = (await chrome.tabs.sendMessage(tabId, {
      type: 'GET_VIDEO_STATE',
    } satisfies ExtensionMessage)) as VideoState | null | undefined;
    return response ?? null;
  };

  try {
    return await sendGetState();
  } catch {
    // Retry once after injecting content script into already-open tabs (e.g. after extension reload).
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content-scripts/content.js'],
      });
      return await sendGetState();
    } catch {
      return null;
    }
  }
}

interface CaptureCycleResult {
  ok: boolean;
  result?: OffscreenProcessResult;
  error?: string;
}

async function executeCaptureCycle(options: {
  force: boolean;
  sessionId?: string | null;
  tabId?: number | null;
}): Promise<CaptureCycleResult> {
  const settings = await loadRuntimeSettings();
  const targetTab = await resolveTab(options.tabId ?? activeTabId);

  if (!targetTab || typeof targetTab.id !== 'number' || typeof targetTab.windowId !== 'number') {
    if (capturing && !options.force) {
      stopCapture('Capture stopped: video tab closed');
    }
    return { ok: false, error: 'No active tab available for capture' };
  }

  if (capturing && !options.force) {
    if (targetTab.active === false) {
      stopCapture('Capture stopped: switched away from video tab');
      return { ok: false, error: 'Capture stopped: switched away from video tab' };
    }
    const tabVideoId = extractVideoIdentity(targetTab.url);
    if (activeVideoIdentity && tabVideoId && tabVideoId !== activeVideoIdentity) {
      stopCapture('Capture stopped: video changed');
      return { ok: false, error: 'Capture stopped: video changed' };
    }
  }

  const videoState = await queryTabVideoState(targetTab.id);
  if (!videoState) {
    if (capturing && !options.force) {
      stopCapture('Capture stopped: video closed or unavailable');
    }
    return {
      ok: false,
      error: 'Could not reach the YouTube video content script on this tab. Refresh the YouTube tab and retry.',
    };
  }

  if (capturing && !options.force) {
    const stateVideoId = extractVideoIdentity(videoState.url);
    if (activeVideoIdentity && stateVideoId && stateVideoId !== activeVideoIdentity) {
      stopCapture('Capture stopped: video changed');
      return { ok: false, error: 'Capture stopped: video changed' };
    }
    if (!videoState.rect) {
      stopCapture('Capture stopped: video closed or unavailable');
      return { ok: false, error: 'Capture stopped: video closed or unavailable' };
    }
    if (videoState.ended) {
      stopCapture('Capture stopped: video ended');
      return { ok: false, error: 'Capture stopped: video ended' };
    }
  }

  let dataUrl: string;
  try {
    dataUrl = await chrome.tabs.captureVisibleTab(targetTab.windowId, {
      format: 'jpeg',
      quality: 88,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'captureVisibleTab failed';
    return { ok: false, error: message };
  }

  await ensureOffscreenDocument();

  const processMessage: Extract<ExtensionMessage, { type: 'OFFSCREEN_PROCESS_FRAME' }> = {
    type: 'OFFSCREEN_PROCESS_FRAME',
    dataUrl,
    rect: videoState.rect ?? EMPTY_VIDEO_RECT,
    diffThreshold: settings.diffThreshold,
    settleDurationMs: settings.settleDurationMs,
    force: options.force,
    timestampSec: videoState.currentTime,
  };

  let result: OffscreenProcessResult;
  try {
    result = (await chrome.runtime.sendMessage(processMessage)) as OffscreenProcessResult;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Offscreen frame processing failed';
    return { ok: false, error: message };
  }

  lastVideoState = videoState;
  lastDiffScore = typeof result?.diffScore === 'number' ? result.diffScore : 0;

  if (result.status === 'locked') {
    captureState = 'capturing';
  } else if (result.status === 'settling') {
    captureState = 'settling';
  } else {
    captureState = capturing ? 'watching' : 'idle';
  }

  safeBroadcast({
    type: 'CAPTURE_TICK',
    status: getCaptureStatus(),
  });

  if (
    result.status === 'locked' &&
    result.croppedDataUrl &&
    result.thumbnailDataUrl &&
    result.frameHash
  ) {
    const effectiveSessionId = options.sessionId ?? activeSessionId ?? 'default';
    safeBroadcast({
      type: 'KEYFRAME_CAPTURED',
      sessionId: effectiveSessionId,
      timestampSec: videoState.currentTime,
      capturedAt: Date.now(),
      frameHash: result.frameHash,
      croppedDataUrl: result.croppedDataUrl,
      thumbnailDataUrl: result.thumbnailDataUrl,
      width: result.width ?? 0,
      height: result.height ?? 0,
      diffScore: result.diffScore,
      source: videoState.source,
      videoTitle: videoState.title,
      videoUrl: videoState.url,
    });
  }

  // After broadcasting the locked tick, restore steady monitoring state.
  if (result.status === 'locked') {
    captureState = capturing ? 'watching' : 'idle';
  }

  return { ok: true, result };
}

const captureGate = createCaptureGate(executeCaptureCycle, { ok: true });

function runCaptureCycle(options: {
  force: boolean;
  sessionId?: string | null;
  tabId?: number | null;
}): Promise<CaptureCycleResult> {
  return captureGate.run(options);
}

function stopCaptureTimer(): void {
  if (captureTimer !== null) {
    clearInterval(captureTimer);
    captureTimer = null;
  }
}

function startCaptureTimer(intervalMs: number): void {
  stopCaptureTimer();
  activeIntervalMs = Math.max(MIN_CAPTURE_INTERVAL_MS, Math.round(intervalMs));
  captureTimer = setInterval(() => {
    if (!capturing) return;
    void runCaptureCycle({ force: false });
  }, activeIntervalMs);
}

function stopCapture(reason?: string): CaptureStatus {
  stopCaptureTimer();
  capturing = false;
  captureState = 'idle';
  activeTabId = null;
  activeWindowId = null;
  activeVideoIdentity = null;
  activeSessionId = null;
  lastStopReason = reason;
  const status = getCaptureStatus();
  safeBroadcast({ type: 'CAPTURE_TICK', status });
  return status;
}

async function handleCaptureStart(
  message: Extract<ExtensionMessage, { type: 'CAPTURE_START' }>,
): Promise<{ ok: boolean; status: CaptureStatus; error?: string }> {
  const targetTab = await resolveTab(message.tabId);
  if (!targetTab || typeof targetTab.id !== 'number') {
    return {
      ok: false,
      status: getCaptureStatus(),
      error: 'No active tab found to capture.',
    };
  }

  const settings = await loadRuntimeSettings();

  stopCaptureTimer();
  activeTabId = targetTab.id;
  activeWindowId = typeof targetTab.windowId === 'number' ? targetTab.windowId : null;
  activeVideoIdentity = extractVideoIdentity(targetTab.url);
  activeSessionId = message.sessionId;
  capturing = true;
  lastDiffScore = 0;
  lastStopReason = undefined;
  captureState = 'watching';

  try {
    await resetOffscreenDedup();
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Failed to initialize offscreen document';
    capturing = false;
    captureState = 'idle';
    return { ok: false, status: getCaptureStatus(), error: errMsg };
  }

  startCaptureTimer(settings.captureIntervalMs);

  // Run immediate initial keyframe capture without waiting for the first interval tick.
  const firstResult = await runCaptureCycle({
    force: true,
    sessionId: message.sessionId,
    tabId: targetTab.id,
  });

  if (!firstResult.ok) {
    stopCapture();
    return {
      ok: false,
      status: getCaptureStatus(),
      error: firstResult.error,
    };
  }

  return { ok: true, status: getCaptureStatus() };
}

async function handleSeekActiveTab(
  message: Extract<ExtensionMessage, { type: 'SEEK_ACTIVE_TAB' }>,
): Promise<{ ok: boolean; currentTime?: number }> {
  const targetTab = await resolveTab(message.tabId ?? activeTabId);
  if (!targetTab || typeof targetTab.id !== 'number') {
    return { ok: false };
  }

  try {
    const response = (await chrome.tabs.sendMessage(targetTab.id, {
      type: 'SEEK_VIDEO',
      timeSec: message.timeSec,
    } satisfies ExtensionMessage)) as { ok: boolean; currentTime?: number } | undefined;
    return response ?? { ok: false };
  } catch {
    return { ok: false };
  }
}

export default defineBackground(() => {
  configureSidePanel();

  chrome.runtime.onInstalled.addListener(() => {
    configureSidePanel();
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    if (capturing && activeTabId === tabId) {
      stopCapture('Capture stopped: video tab closed');
    }
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (!capturing || activeTabId !== tabId || !changeInfo.url) return;
    const nextVideoId = extractVideoIdentity(changeInfo.url);
    if (activeVideoIdentity && nextVideoId !== activeVideoIdentity) {
      stopCapture('Capture stopped: video changed');
    }
  });

  chrome.tabs.onActivated.addListener((activeInfo) => {
    if (
      capturing &&
      activeWindowId !== null &&
      activeInfo.windowId === activeWindowId &&
      activeInfo.tabId !== activeTabId
    ) {
      stopCapture('Capture stopped: switched away from video tab');
    }
  });

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name === 'framenote-keepalive') {
      port.onDisconnect.addListener(() => undefined);
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[SETTINGS_STORAGE_KEY]) return;
    if (!capturing) return;

    const nextSettings = changes[SETTINGS_STORAGE_KEY].newValue as
      | Partial<FrameNoteSettings>
      | undefined;
    if (
      nextSettings &&
      typeof nextSettings.captureIntervalMs === 'number' &&
      Number.isFinite(nextSettings.captureIntervalMs)
    ) {
      const clamped = Math.max(MIN_CAPTURE_INTERVAL_MS, Math.round(nextSettings.captureIntervalMs));
      if (clamped !== activeIntervalMs) {
        startCaptureTimer(clamped);
      }
    }
  });

  chrome.runtime.onMessage.addListener(
    (
      message: ExtensionMessage | undefined,
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void,
    ) => {
      if (!message || typeof message !== 'object' || !('type' in message)) {
        return false;
      }

      switch (message.type) {
        case 'CAPTURE_START':
          handleCaptureStart(message)
            .then((res) => sendResponse(res))
            .catch((error) => {
              sendResponse({
                ok: false,
                status: getCaptureStatus(),
                error: error instanceof Error ? error.message : 'Failed to start capture',
              });
            });
          return true;

        case 'CAPTURE_STOP':
          sendResponse({ ok: true, status: stopCapture() });
          return false;

        case 'CAPTURE_SNAP_NOW':
          runCaptureCycle({
            force: true,
            sessionId: message.sessionId ?? activeSessionId,
            tabId: activeTabId,
          })
            .then((res) => sendResponse(res))
            .catch((error) => {
              sendResponse({
                ok: false,
                error: error instanceof Error ? error.message : 'Manual snap failed',
              });
            });
          return true;

        case 'CAPTURE_STATUS_GET':
          sendResponse(getCaptureStatus());
          return false;

        case 'SEEK_ACTIVE_TAB':
          handleSeekActiveTab(message)
            .then((res) => sendResponse(res))
            .catch(() => sendResponse({ ok: false }));
          return true;

        default:
          // Ignore offscreen, content-script, and broadcast messages.
          return false;
      }
    },
  );
});
