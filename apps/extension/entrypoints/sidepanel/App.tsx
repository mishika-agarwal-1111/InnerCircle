import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Film,
  Loader2,
  Play,
  Search,
  Sparkles,
  Square,
  Tv,
} from 'lucide-react';
import {
  analyzeFrameWithVision,
  createDemoSession,
  stripDataUrlPrefix,
} from '../../lib/api';
import {
  getLatestCard,
  mergeCardInPlace,
  shouldMergeIntoCard,
} from '../../lib/card-merger';
import { runLocalOcr } from '../../lib/ocr';
import {
  deleteFrameImage,
  loadSessions,
  loadSettings,
  saveFrameImage,
  saveSessions,
  saveSettings,
  upsertSession,
} from '../../lib/storage';
import type {
  AudioNoteSegment,
  CaptureSource,
  CaptureStatus,
  ExtensionMessage,
  FrameNoteSettings,
  StudyCard as StudyCardType,
  StudySession,
} from '../../lib/types';
import { DEFAULT_SETTINGS } from '../../lib/types';
import {
  downloadTextFile,
  exportSessionToAnkiCsv,
  exportSessionToMarkdown,
} from './components/exporter';
import { HeaderBar } from './components/HeaderBar';
import {
  LocalMp4Uploader,
  type LocalMp4UploaderHandle,
} from './components/LocalMp4Uploader';
import { SettingsDrawer } from './components/SettingsDrawer';
import { StudyCard } from './components/StudyCard';

type FilterChip = 'all' | 'review' | 'code' | 'math' | 'diagram';

const FILTER_CHIPS: { id: FilterChip; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'review', label: 'Needs Review' },
  { id: 'code', label: 'Code' },
  { id: 'math', label: 'Math' },
  { id: 'diagram', label: 'Diagram' },
];

const INITIAL_CAPTURE_STATUS: CaptureStatus = {
  capturing: false,
  activeTabId: null,
  sessionId: null,
  videoState: null,
  lastDiffScore: 0,
  state: 'idle',
};

function hasChromeRuntime(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.sendMessage);
}

function createEmptySession(source: CaptureSource = 'youtube-tab', title?: string): StudySession {
  const now = Date.now();
  return {
    id: `session-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: title || (source === 'local-mp4' ? 'Local MP4 Lecture' : 'New Lecture Session'),
    source,
    createdAt: now,
    updatedAt: now,
    cards: [],
  };
}

function sanitizeFileName(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'framenote-session'
  );
}

export const App: React.FC = () => {
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [settings, setSettings] = useState<FrameNoteSettings>(DEFAULT_SETTINGS);
  const [mode, setMode] = useState<'youtube-tab' | 'local-mp4'>('youtube-tab');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [captureStatus, setCaptureStatus] = useState<CaptureStatus>(INITIAL_CAPTURE_STATUS);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [filterChip, setFilterChip] = useState<FilterChip>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'timeline'>('newest');
  const [dismissedStopReason, setDismissedStopReason] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [hydrated, setHydrated] = useState(false);

  // Keep MV3 service worker awake while auto-capture is running.
  useEffect(() => {
    if (!captureStatus.capturing || !hasChromeRuntime() || !chrome.runtime.connect) {
      return;
    }
    const port = chrome.runtime.connect({ name: 'framenote-keepalive' });
    return () => {
      try {
        port.disconnect();
      } catch {
        // Port may already be closed
      }
    };
  }, [captureStatus.capturing]);

  // Reset dismissed stop banner when a new stop reason arrives or capture restarts.
  useEffect(() => {
    if (captureStatus.capturing) {
      setDismissedStopReason(null);
    }
  }, [captureStatus.capturing]);

  const mp4Ref = useRef<LocalMp4UploaderHandle | null>(null);
  const settingsRef = useRef<FrameNoteSettings>(settings);
  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  const sessionsRef = useRef<StudySession[]>(sessions);
  const keyframeBusyRef = useRef(false);
  const pendingKeyframeRef = useRef<
    Extract<ExtensionMessage, { type: 'KEYFRAME_CAPTURED' }> | null
  >(null);

  settingsRef.current = settings;
  activeSessionIdRef.current = activeSessionId;
  sessionsRef.current = sessions;

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  const activeBadgeMode: CaptureSource =
    activeSession?.source === 'demo-fixture' || settings.demoMode
      ? 'demo-fixture'
      : mode;

  // Hydrate settings & sessions on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [loadedSettings, loadedSessions] = await Promise.all([
        loadSettings(),
        loadSessions(),
      ]);
      if (cancelled) return;
      setSettings(loadedSettings);

      if (loadedSessions.length > 0) {
        setSessions(loadedSessions);
        setActiveSessionId(loadedSessions[0].id);
        if (loadedSessions[0].source === 'local-mp4') {
          setMode('local-mp4');
        }
      } else if (loadedSettings.demoMode) {
        const demo = createDemoSession();
        const saved = await upsertSession(demo);
        if (!cancelled) {
          setSessions(saved);
          setActiveSessionId(demo.id);
        }
      }

      if (hasChromeRuntime()) {
        try {
          const status = (await chrome.runtime.sendMessage({
            type: 'CAPTURE_STATUS_GET',
          } satisfies ExtensionMessage)) as CaptureStatus | undefined;
          if (!cancelled && status && typeof status.capturing === 'boolean') {
            setCaptureStatus(status);
          }
        } catch {
          // Background worker may not be awake yet
        }
      }

      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistSessionUpdate = useCallback(
    async (updater: (prev: StudySession) => StudySession, targetId?: string) => {
      const sid = targetId ?? activeSessionIdRef.current;
      if (!sid) return;

      const prevList = sessionsRef.current;
      const idx = prevList.findIndex((s) => s.id === sid);
      if (idx === -1) return;

      const updatedSession: StudySession = {
        ...updater(prevList[idx]),
        updatedAt: Date.now(),
      };
      const nextList = [...prevList];
      nextList[idx] = updatedSession;
      nextList.sort((a, b) => b.updatedAt - a.updatedAt);

      sessionsRef.current = nextList;
      setSessions(nextList);
      await upsertSession(updatedSession);
    },
    [],
  );

  const appendCardToSession = useCallback(
    async (
      card: StudyCardType,
      fallbackMeta?: { title?: string; url?: string; source?: CaptureSource },
    ) => {
      const prevList = sessionsRef.current;
      const idx = prevList.findIndex((s) => s.id === card.sessionId);
      let savedSession: StudySession;
      let nextList: StudySession[];

      if (idx === -1) {
        savedSession = createEmptySession(
          fallbackMeta?.source ?? 'youtube-tab',
          fallbackMeta?.title,
        );
        savedSession.id = card.sessionId;
        savedSession.sourceUrl = fallbackMeta?.url;
        savedSession.cards = [card];
        nextList = [savedSession, ...prevList];
      } else {
        const existing = prevList[idx];
        const nextCards = [...existing.cards, card].sort(
          (a, b) => a.timestampSec - b.timestampSec,
        );
        savedSession = {
          ...existing,
          title:
            existing.title === 'New Lecture Session' && fallbackMeta?.title
              ? fallbackMeta.title
              : existing.title,
          sourceUrl: existing.sourceUrl ?? fallbackMeta?.url,
          updatedAt: Date.now(),
          cards: nextCards,
        };
        nextList = [...prevList];
        nextList[idx] = savedSession;
        nextList.sort((a, b) => b.updatedAt - a.updatedAt);
      }

      sessionsRef.current = nextList;
      setSessions(nextList);
      await upsertSession(savedSession);
    },
    [],
  );

  const updateCardInSession = useCallback(
    (updated: StudyCardType) => {
      void persistSessionUpdate((session) => {
        const hasExactId = session.cards.some((c) => c.id === updated.id);
        return {
          ...session,
          cards: session.cards.map((c) => {
            if (c.id === updated.id) return updated;
            if (
              !hasExactId &&
              c.provenance !== 'edited' &&
              updated.frameHash &&
              c.frameHash === updated.frameHash
            ) {
              return mergeCardInPlace(c, updated);
            }
            return c;
          }),
        };
      }, updated.sessionId);
    },
    [persistSessionUpdate],
  );

  const upsertOrAppendCard = useCallback(
    async (
      card: StudyCardType,
      options?: {
        diffScore?: number;
        fallbackMeta?: { title?: string; url?: string; source?: CaptureSource };
      },
    ): Promise<StudyCardType> => {
      const existingSession = sessionsRef.current.find((s) => s.id === card.sessionId);
      const latestCard = existingSession ? getLatestCard(existingSession.cards) : null;

      if (latestCard && shouldMergeIntoCard(latestCard, card, options?.diffScore)) {
        const merged = mergeCardInPlace(latestCard, card);
        const oldImageKey = latestCard.imageKey;
        await persistSessionUpdate(
          (session) => ({
            ...session,
            cards: session.cards.map((c) => (c.id === latestCard.id ? merged : c)),
          }),
          card.sessionId,
        );
        if (oldImageKey && oldImageKey !== merged.imageKey) {
          void deleteFrameImage(oldImageKey).catch(() => undefined);
        }
        return merged;
      }

      await appendCardToSession(card, options?.fallbackMeta);
      return card;
    },
    [appendCardToSession, persistSessionUpdate],
  );

  const deleteCardInSession = useCallback(
    (cardId: string) => {
      void persistSessionUpdate((session) => ({
        ...session,
        cards: session.cards.filter((c) => c.id !== cardId),
      }));
    },
    [persistSessionUpdate],
  );

  const processCapturedKeyframe = useCallback(
    async (message: Extract<ExtensionMessage, { type: 'KEYFRAME_CAPTURED' }>) => {
      setOcrRunning(true);
      try {
        const currentSettings = settingsRef.current;
        const sessionId = message.sessionId || activeSessionIdRef.current || 'default';
        const fallbackMeta = {
          title: message.videoTitle?.replace(/\s*-\s*YouTube$/i, ''),
          url: message.videoUrl,
          source: message.source,
        };
        const imageKey = `frame:${message.frameHash}`;
        await saveFrameImage(imageKey, message.croppedDataUrl);

        const ocr = await runLocalOcr(message.croppedDataUrl, {
          enableDarkModeInversion: currentSettings.enableDarkModePreprocess,
          confidenceThreshold: currentSettings.visionConfidenceThreshold,
        });

        const ocrCard: StudyCardType = {
          id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          sessionId,
          timestampSec: message.timestampSec,
          capturedAt: message.capturedAt,
          frameHash: message.frameHash,
          imageKey,
          thumbnailDataUrl: message.thumbnailDataUrl,
          provenance: 'local-ocr',
          category: ocr.category,
          ocrConfidence: ocr.averageConfidence,
          needsVisionReview: ocr.needsVisionReview,
          visionStatus: 'idle',
          title: ocr.suggestedTitle || `Frame @ ${Math.floor(message.timestampSec)}s`,
          markdown: ocr.formattedMarkdown || ocr.rawText,
          codeBlocks: ocr.codeBlocks,
          latexBlocks: ocr.latexBlocks,
          audioNotes: [],
          rawOcrText: ocr.rawText,
          darkModeInverted: ocr.darkModeInverted,
        };

        const existingSession = sessionsRef.current.find((s) => s.id === sessionId);
        const latestCard = existingSession ? getLatestCard(existingSession.cards) : null;

        if (currentSettings.autoEscalateVision && ocrCard.needsVisionReview) {
          const isVisualContinuation = Boolean(
            latestCard &&
              latestCard.provenance !== 'edited' &&
              message.diffScore < 0.35,
          );

          if (isVisualContinuation && latestCard) {
            // Keep clean previous content visible while Vision AI updates it in-place.
            updateCardInSession({
              ...latestCard,
              visionStatus: 'loading',
              visionError: undefined,
            });
            try {
              const { base64, mimeType } = stripDataUrlPrefix(message.croppedDataUrl);
              const res = await analyzeFrameWithVision(
                {
                  imageBase64: base64,
                  mimeType,
                  frameHash: message.frameHash,
                  timestampSec: message.timestampSec,
                  rawOcrText: ocr.rawText,
                  ocrConfidence: ocr.averageConfidence,
                },
                currentSettings,
              );
              const visionCard: StudyCardType = {
                ...ocrCard,
                provenance: 'vision-ai',
                visionStatus: 'done',
                visionError: undefined,
                needsVisionReview: false,
                title: res.title || ocrCard.title,
                category: res.category || ocrCard.category,
                markdown: res.markdown || ocrCard.markdown,
                codeBlocks: Array.isArray(res.codeBlocks) ? res.codeBlocks : [],
                latexBlocks: Array.isArray(res.latexBlocks) ? res.latexBlocks : [],
                ocrConfidence: res.confidence,
              };

              if (shouldMergeIntoCard(latestCard, visionCard, message.diffScore)) {
                const merged = mergeCardInPlace(latestCard, visionCard);
                const oldImageKey = latestCard.imageKey;
                await persistSessionUpdate(
                  (session) => ({
                    ...session,
                    cards: session.cards.map((c) => (c.id === latestCard.id ? merged : c)),
                  }),
                  sessionId,
                );
                if (oldImageKey && oldImageKey !== merged.imageKey) {
                  void deleteFrameImage(oldImageKey).catch(() => undefined);
                }
              } else {
                updateCardInSession({
                  ...latestCard,
                  visionStatus: latestCard.provenance === 'vision-ai' ? 'done' : 'idle',
                });
                await appendCardToSession(visionCard, fallbackMeta);
              }
            } catch (err) {
              updateCardInSession({
                ...latestCard,
                visionStatus: 'error',
                visionError:
                  err instanceof Error ? err.message : 'Auto Vision AI failed',
              });
            }
            return;
          }

          // New distinct scene or no previous mergeable card: append and escalate.
          await appendCardToSession(
            { ...ocrCard, visionStatus: 'loading' },
            fallbackMeta,
          );
          try {
            const { base64, mimeType } = stripDataUrlPrefix(message.croppedDataUrl);
            const res = await analyzeFrameWithVision(
              {
                imageBase64: base64,
                mimeType,
                frameHash: message.frameHash,
                timestampSec: message.timestampSec,
                rawOcrText: ocr.rawText,
                ocrConfidence: ocr.averageConfidence,
              },
              currentSettings,
            );
            const visionCard: StudyCardType = {
              ...ocrCard,
              provenance: 'vision-ai',
              visionStatus: 'done',
              visionError: undefined,
              needsVisionReview: false,
              title: res.title || ocrCard.title,
              category: res.category || ocrCard.category,
              markdown: res.markdown || ocrCard.markdown,
              codeBlocks: Array.isArray(res.codeBlocks) ? res.codeBlocks : [],
              latexBlocks: Array.isArray(res.latexBlocks) ? res.latexBlocks : [],
              ocrConfidence: res.confidence,
            };

            if (
              latestCard &&
              shouldMergeIntoCard(latestCard, visionCard, message.diffScore)
            ) {
              const merged = mergeCardInPlace(latestCard, visionCard);
              const oldImageKey = latestCard.imageKey;
              await persistSessionUpdate(
                (session) => ({
                  ...session,
                  cards: session.cards
                    .filter((c) => c.id !== ocrCard.id)
                    .map((c) => (c.id === latestCard.id ? merged : c)),
                }),
                sessionId,
              );
              if (oldImageKey && oldImageKey !== merged.imageKey) {
                void deleteFrameImage(oldImageKey).catch(() => undefined);
              }
            } else {
              updateCardInSession(visionCard);
            }
          } catch (err) {
            updateCardInSession({
              ...ocrCard,
              visionStatus: 'error',
              visionError:
                err instanceof Error ? err.message : 'Auto Vision AI failed',
            });
          }
          return;
        }

        // Local-OCR-only mode: merge in-place when continuing the same card.
        await upsertOrAppendCard(ocrCard, {
          diffScore: message.diffScore,
          fallbackMeta,
        });
      } catch (err) {
        setCaptureError(
          err instanceof Error ? err.message : 'Failed to process captured frame',
        );
      } finally {
        setOcrRunning(false);
      }
    },
    [appendCardToSession, persistSessionUpdate, updateCardInSession, upsertOrAppendCard],
  );

  // Subscribe to background worker messages (KEYFRAME_CAPTURED & CAPTURE_TICK)
  useEffect(() => {
    if (!hasChromeRuntime() || !chrome.runtime.onMessage) return;

    const drainQueue = async () => {
      if (keyframeBusyRef.current) return;
      keyframeBusyRef.current = true;
      try {
        while (pendingKeyframeRef.current) {
          const nextMsg = pendingKeyframeRef.current;
          pendingKeyframeRef.current = null;
          await processCapturedKeyframe(nextMsg);
        }
      } finally {
        keyframeBusyRef.current = false;
      }
    };

    const listener = (message: ExtensionMessage) => {
      if (!message || typeof message !== 'object') return;

      if (message.type === 'CAPTURE_TICK') {
        setCaptureStatus(message.status);
        return;
      }

      if (message.type === 'KEYFRAME_CAPTURED') {
        // Latest-wins serialized queue: avoid racing/overlapping Vision calls.
        pendingKeyframeRef.current = message;
        void drainQueue();
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [processCapturedKeyframe]);

  const handleSettingsChange = (next: FrameNoteSettings) => {
    setSettings(next);
    void saveSettings(next);
  };

  const handleLoadDemoSession = async () => {
    const demo = createDemoSession();
    const nextSettings: FrameNoteSettings = { ...settings, demoMode: true };
    setSettings(nextSettings);
    await saveSettings(nextSettings);
    const saved = await upsertSession(demo);
    setSessions(saved);
    setActiveSessionId(demo.id);
    setFilterChip('all');
    setSearchQuery('');
  };

  const handleToggleDemoMode = async (enabled: boolean) => {
    const nextSettings: FrameNoteSettings = { ...settings, demoMode: enabled };
    setSettings(nextSettings);
    await saveSettings(nextSettings);
    if (enabled) {
      const demo = createDemoSession();
      const saved = await upsertSession(demo);
      setSessions(saved);
      setActiveSessionId(demo.id);
    }
  };

  const handleNewSession = async () => {
    const fresh = createEmptySession(mode);
    const nextList = [fresh, ...sessions];
    setSessions(nextList);
    setActiveSessionId(fresh.id);
    await saveSessions(nextList);
  };

  const ensureActiveSession = async (): Promise<StudySession> => {
    if (activeSession) return activeSession;
    const fresh = createEmptySession(mode);
    const saved = await upsertSession(fresh);
    setSessions(saved);
    setActiveSessionId(fresh.id);
    return fresh;
  };

  const handleStartCapture = async () => {
    if (!hasChromeRuntime()) {
      setCaptureError('YouTube tab capture is only available inside the Chrome Extension. Try Local MP4 or Demo Lecture!');
      return;
    }
    setCaptureBusy(true);
    setCaptureError(null);
    try {
      const session = await ensureActiveSession();
      const res = (await chrome.runtime.sendMessage({
        type: 'CAPTURE_START',
        sessionId: session.id,
      } satisfies ExtensionMessage)) as { ok: boolean; status?: CaptureStatus; error?: string };
      if (res?.status) setCaptureStatus(res.status);
      if (!res?.ok) {
        setCaptureError(res?.error || 'Could not start capture on active tab.');
      }
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : 'Failed to start capture');
    } finally {
      setCaptureBusy(false);
    }
  };

  const handleStopCapture = async () => {
    if (!hasChromeRuntime()) return;
    setCaptureBusy(true);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'CAPTURE_STOP',
      } satisfies ExtensionMessage)) as { ok: boolean; status?: CaptureStatus };
      if (res?.status) setCaptureStatus(res.status);
    } finally {
      setCaptureBusy(false);
    }
  };

  const handleSnapFrame = async () => {
    if (!hasChromeRuntime()) {
      setCaptureError('Tab snapping requires the Chrome Extension context.');
      return;
    }
    setCaptureBusy(true);
    setCaptureError(null);
    try {
      const session = await ensureActiveSession();
      const res = (await chrome.runtime.sendMessage({
        type: 'CAPTURE_SNAP_NOW',
        sessionId: session.id,
      } satisfies ExtensionMessage)) as { ok: boolean; error?: string };
      if (!res?.ok) {
        setCaptureError(res?.error || 'Could not snap current frame.');
      }
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : 'Snap failed');
    } finally {
      setCaptureBusy(false);
    }
  };

  const handleSeek = async (timestampSec: number) => {
    if (mode === 'local-mp4' || activeSession?.source === 'local-mp4') {
      mp4Ref.current?.seekTo(timestampSec);
      return;
    }
    if (!hasChromeRuntime()) return;
    try {
      await chrome.runtime.sendMessage({
        type: 'SEEK_ACTIVE_TAB',
        timeSec: timestampSec,
      } satisfies ExtensionMessage);
    } catch {
      // Ignore if tab has closed or isn't YouTube
    }
  };

  const handleAttachAudioToNearest = (
    timestampSec: number,
    segments: AudioNoteSegment[],
  ) => {
    if (!activeSession || activeSession.cards.length === 0 || segments.length === 0) {
      return;
    }
    let nearest = activeSession.cards[0];
    let minDelta = Math.abs(nearest.timestampSec - timestampSec);
    for (const c of activeSession.cards) {
      const d = Math.abs(c.timestampSec - timestampSec);
      if (d < minDelta) {
        minDelta = d;
        nearest = c;
      }
    }
    updateCardInSession({
      ...nearest,
      audioNotes: [...nearest.audioNotes, ...segments],
    });
  };

  const handleExportMarkdown = () => {
    if (!activeSession) return;
    const md = exportSessionToMarkdown(activeSession);
    downloadTextFile(
      `${sanitizeFileName(activeSession.title)}.md`,
      md,
      'text/markdown;charset=utf-8',
    );
  };

  const handleExportAnki = () => {
    if (!activeSession) return;
    const csv = exportSessionToAnkiCsv(activeSession);
    downloadTextFile(
      `${sanitizeFileName(activeSession.title)}-anki.csv`,
      csv,
      'text/csv;charset=utf-8',
    );
  };

  const filteredCards = useMemo(() => {
    const cards = activeSession?.cards ?? [];
    const q = searchQuery.trim().toLowerCase();
    const matching = cards.filter((card) => {
      if (filterChip === 'review' && !card.needsVisionReview) return false;
      if (
        (filterChip === 'code' || filterChip === 'math' || filterChip === 'diagram') &&
        card.category !== filterChip
      ) {
        return false;
      }
      if (!q) return true;
      const hay = [
        card.title,
        card.markdown,
        card.rawOcrText,
        ...card.audioNotes.map((n) => n.text),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
    return [...matching].sort((a, b) =>
      sortOrder === 'newest'
        ? b.timestampSec - a.timestampSec || b.capturedAt - a.capturedAt
        : a.timestampSec - b.timestampSec || a.capturedAt - b.capturedAt,
    );
  }, [activeSession, filterChip, searchQuery, sortOrder]);

  const reviewCount = useMemo(
    () => (activeSession?.cards ?? []).filter((c) => c.needsVisionReview).length,
    [activeSession],
  );

  const diffBarPct = Math.min(100, Math.round(captureStatus.lastDiffScore * 100 * 3));

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-hidden bg-[#0b0f17] text-slate-100">
      <HeaderBar
        sessions={sessions}
        activeSessionId={activeSessionId}
        activeMode={activeBadgeMode}
        hasCards={(activeSession?.cards.length ?? 0) > 0}
        onSelectSession={(id) => {
          setActiveSessionId(id);
          const found = sessions.find((s) => s.id === id);
          if (found?.source === 'local-mp4') setMode('local-mp4');
          else if (found?.source === 'youtube-tab') setMode('youtube-tab');
        }}
        onNewSession={handleNewSession}
        onExportMarkdown={handleExportMarkdown}
        onExportAnki={handleExportAnki}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex-1 space-y-2.5 p-2.5 pb-6">
        {/* Source mode toggle */}
        <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-1">
          <button
            type="button"
            onClick={() => setMode('youtube-tab')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11.5px] font-medium transition cursor-pointer ${
              mode === 'youtube-tab'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Tv className="h-3.5 w-3.5" />
            <span>YouTube Tab</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('local-mp4')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11.5px] font-medium transition cursor-pointer ${
              mode === 'local-mp4'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            <span>Local MP4</span>
          </button>
        </div>

        {/* Capture controls panel */}
        {mode === 'youtube-tab' ? (
          <section className="space-y-2 rounded-xl border border-slate-800 bg-[#111827] p-2.5">
            <div className="flex items-center gap-1.5">
              {captureStatus.capturing ? (
                <button
                  type="button"
                  onClick={handleStopCapture}
                  disabled={captureBusy}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11.5px] font-semibold text-rose-200 transition hover:bg-rose-500/25 cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop Capture</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartCapture}
                  disabled={captureBusy}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-gradient-to-r from-sky-500 to-indigo-500 px-2.5 py-1.5 text-[11.5px] font-semibold text-white shadow-sm transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Start Auto-Capture</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSnapFrame}
                disabled={captureBusy || ocrRunning}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11.5px] font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
              >
                {ocrRunning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-sky-400" />
                )}
                <span>Snap Frame</span>
              </button>
            </div>

            {/* Status & live diff meter */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="text-slate-400">
                  Diff:{' '}
                  <span className="font-mono text-slate-200">
                    {(captureStatus.lastDiffScore * 100).toFixed(1)}%
                  </span>
                  {ocrRunning && (
                    <span className="ml-2 text-sky-300">Running OCR…</span>
                  )}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0 text-[10px] font-medium capitalize ${
                    captureStatus.state === 'capturing'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : captureStatus.state === 'settling'
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : captureStatus.state === 'watching'
                          ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                          : 'border-slate-700 bg-slate-800/80 text-slate-400'
                  }`}
                >
                  {captureStatus.capturing && (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  )}
                  {captureStatus.state}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    captureStatus.state === 'settling'
                      ? 'bg-amber-400'
                      : captureStatus.capturing
                        ? 'bg-sky-400'
                        : 'bg-slate-600'
                  }`}
                  style={{ width: `${diffBarPct}%` }}
                />
              </div>
            </div>

            {captureError && (
              <p className="break-words rounded-md border border-rose-500/30 bg-rose-950/35 px-2 py-1 text-[10.5px] text-rose-200">
                {captureError}
              </p>
            )}

            {!captureStatus.capturing &&
              captureStatus.stopReason &&
              captureStatus.stopReason !== dismissedStopReason && (
                <div className="flex items-center justify-between gap-2 rounded-md border border-amber-500/35 bg-amber-950/35 px-2 py-1 text-[10.5px] text-amber-200">
                  <span className="min-w-0 break-words">{captureStatus.stopReason}</span>
                  <button
                    type="button"
                    onClick={() => setDismissedStopReason(captureStatus.stopReason ?? null)}
                    className="shrink-0 text-amber-300/80 hover:text-amber-100 cursor-pointer"
                    aria-label="Dismiss status message"
                  >
                    ×
                  </button>
                </div>
              )}
          </section>
        ) : (
          <LocalMp4Uploader
            ref={mp4Ref}
            sessionId={activeSession?.id ?? 'local-mp4-pending'}
            settings={settings}
            onKeyframeCreated={(card) => {
              void upsertOrAppendCard(card, {
                fallbackMeta: { source: 'local-mp4' },
              });
            }}
            onKeyframeUpdated={updateCardInSession}
            onAudioNotesCaptured={handleAttachAudioToNearest}
            onVideoLoaded={(title) => {
              if (!activeSession || activeSession.cards.length === 0) {
                const fresh = createEmptySession('local-mp4', title);
                void upsertSession(fresh).then((list) => {
                  setSessions(list);
                  setActiveSessionId(fresh.id);
                });
              }
            }}
          />
        )}

        {/* Search & Filter chips */}
        {(activeSession?.cards.length ?? 0) > 0 && (
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code, formulas, Hinglish notes…"
                className="w-full rounded-lg border border-slate-800 bg-slate-900/90 py-1.5 pr-3 pl-8 text-[12px] text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500/60"
              />
            </div>

            <div className="flex items-center justify-between gap-1.5">
              <div className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5">
                {FILTER_CHIPS.map((chip) => {
                  const active = filterChip === chip.id;
                  const badge =
                    chip.id === 'review' && reviewCount > 0 ? reviewCount : null;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFilterChip(chip.id)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? chip.id === 'review'
                            ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                            : 'border-sky-500/50 bg-sky-500/20 text-sky-200'
                          : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <span>{chip.label}</span>
                      {badge !== null && (
                        <span className="rounded-full bg-amber-500/30 px-1.5 text-[10px] font-semibold text-amber-200">
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() =>
                  setSortOrder((prev) => (prev === 'newest' ? 'timeline' : 'newest'))
                }
                title="Toggle card sort order"
                className="shrink-0 rounded-md border border-slate-800 bg-slate-900/90 px-2 py-1 text-[10px] font-medium text-slate-300 transition hover:border-slate-700 hover:text-white cursor-pointer"
              >
                {sortOrder === 'newest' ? 'Newest' : 'Timeline'}
              </button>
            </div>
          </div>
        )}

        {/* Cards feed or Empty state */}
        {!hydrated ? (
          <div className="flex items-center justify-center py-14 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : !activeSession || activeSession.cards.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 px-4 py-8 text-center">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500/20 to-violet-500/20 text-violet-300 ring-1 ring-violet-500/30">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="text-[14px] font-semibold text-white">
              Ready to capture lecture notes
            </h2>
            <p className="mx-auto mt-1 max-w-[280px] text-[12px] leading-relaxed text-slate-400">
              Start auto-capture on a YouTube coding/math lecture, load an offline MP4, or explore a pre-built demo lecture.
            </p>
            <div className="mt-4 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={handleLoadDemoSession}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 to-sky-500 px-4 py-2 text-[12px] font-semibold text-white shadow-md shadow-violet-950/50 transition hover:brightness-110 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Try Demo Lecture</span>
              </button>
            </div>
          </div>
        ) : filteredCards.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-6 text-center text-[12px] text-slate-400">
            No cards match your current filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCards.map((card) => (
              <StudyCard
                key={card.id}
                card={card}
                settings={settings}
                onSeek={handleSeek}
                onUpdateCard={updateCardInSession}
                onDeleteCard={deleteCardInSession}
              />
            ))}
          </div>
        )}
      </main>

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        hasCards={(activeSession?.cards.length ?? 0) > 0}
        onClose={() => setSettingsOpen(false)}
        onChange={handleSettingsChange}
        onToggleDemoMode={handleToggleDemoMode}
        onExportMarkdown={handleExportMarkdown}
        onExportAnki={handleExportAnki}
      />
    </div>
  );
};
