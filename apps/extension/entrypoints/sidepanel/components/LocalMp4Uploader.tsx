import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Camera,
  Loader2,
  Mic,
  Pause,
  Play,
  Square,
  Upload,
} from 'lucide-react';
import {
  analyzeFrameWithVision,
  sha256Hex,
  stripDataUrlPrefix,
  transcribeAudioChunk,
} from '../../../lib/api';
import { runLocalOcr } from '../../../lib/ocr';
import { saveFrameImage } from '../../../lib/storage';
import type {
  AudioNoteSegment,
  FrameNoteSettings,
  StudyCard,
} from '../../../lib/types';
import {
  downsampleToGrayscale,
  FrameDeduplicator,
} from '../../offscreen/dedup';

export interface LocalMp4UploaderHandle {
  seekTo: (sec: number) => void;
}

interface LocalMp4UploaderProps {
  sessionId: string;
  settings: FrameNoteSettings;
  onKeyframeCreated: (card: StudyCard) => void;
  onKeyframeUpdated: (card: StudyCard) => void;
  onAudioNotesCaptured: (timestampSec: number, segments: AudioNoteSegment[]) => void;
  onVideoLoaded?: (title: string) => void;
}

type CapturableVideo = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(stripDataUrlPrefix(result).base64);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio'));
    reader.readAsDataURL(blob);
  });
}

function makeCardId(): string {
  return `card-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const LocalMp4Uploader = forwardRef<
  LocalMp4UploaderHandle,
  LocalMp4UploaderProps
>(function LocalMp4Uploader(
  {
    sessionId,
    settings,
    onKeyframeCreated,
    onKeyframeUpdated,
    onAudioNotesCaptured,
    onVideoLoaded,
  },
  ref,
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dedupRef = useRef<FrameDeduplicator>(
    new FrameDeduplicator({
      diffThreshold: settings.diffThreshold,
      settleDurationMs: settings.settleDurationMs,
    }),
  );
  const objectUrlRef = useRef<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const capturingRef = useRef(false);

  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [autoCapture, setAutoCapture] = useState(false);
  const [diffScore, setDiffScore] = useState(0);
  const [dedupState, setDedupState] = useState<'idle' | 'watching' | 'settling' | 'locked'>('idle');
  const [processingOcr, setProcessingOcr] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSecondsLeft, setRecordSecondsLeft] = useState(0);
  const [statusError, setStatusError] = useState<string | null>(null);

  useImperativeHandle(ref, () => ({
    seekTo(sec: number) {
      const video = videoRef.current;
      if (!video || !Number.isFinite(sec)) return;
      const max = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : sec;
      video.currentTime = Math.max(0, Math.min(sec, max));
    },
  }));

  // Keep deduplicator thresholds synced with settings
  useEffect(() => {
    dedupRef.current.updateConfig({
      diffThreshold: settings.diffThreshold,
      settleDurationMs: settings.settleDurationMs,
    });
  }, [settings.diffThreshold, settings.settleDurationMs]);

  // Revoke object URL and stop active recorder on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, []);

  const captureAndProcessFrame = useCallback(
    async (video: HTMLVideoElement) => {
      if (capturingRef.current || video.videoWidth === 0 || video.videoHeight === 0) {
        return;
      }
      capturingRef.current = true;
      setProcessingOcr(true);
      setStatusError(null);

      try {
        const timestampSec = video.currentTime;
        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = video.videoWidth;
        fullCanvas.height = video.videoHeight;
        const fullCtx = fullCanvas.getContext('2d');
        if (!fullCtx) return;
        fullCtx.drawImage(video, 0, 0, fullCanvas.width, fullCanvas.height);

        const fullDataUrl = fullCanvas.toDataURL('image/jpeg', 0.88);

        const thumbWidth = Math.min(320, fullCanvas.width);
        const thumbHeight = Math.max(
          1,
          Math.round((fullCanvas.height / fullCanvas.width) * thumbWidth),
        );
        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = thumbWidth;
        thumbCanvas.height = thumbHeight;
        const thumbCtx = thumbCanvas.getContext('2d');
        thumbCtx?.drawImage(fullCanvas, 0, 0, thumbWidth, thumbHeight);
        const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);

        const { base64, mimeType } = stripDataUrlPrefix(fullDataUrl);
        const frameHash = await sha256Hex(base64);
        const imageKey = `frame:${frameHash}`;
        await saveFrameImage(imageKey, fullDataUrl);

        const ocr = await runLocalOcr(fullDataUrl, {
          enableDarkModeInversion: settings.enableDarkModePreprocess,
          confidenceThreshold: settings.visionConfidenceThreshold,
        });

        const card: StudyCard = {
          id: makeCardId(),
          sessionId,
          timestampSec,
          capturedAt: Date.now(),
          frameHash,
          imageKey,
          thumbnailDataUrl,
          provenance: 'local-ocr',
          category: ocr.category,
          ocrConfidence: ocr.averageConfidence,
          needsVisionReview: ocr.needsVisionReview,
          visionStatus: 'idle',
          title: ocr.suggestedTitle || `Frame @ ${Math.floor(timestampSec)}s`,
          markdown: ocr.formattedMarkdown || ocr.rawText,
          codeBlocks: ocr.codeBlocks,
          latexBlocks: ocr.latexBlocks,
          audioNotes: [],
          rawOcrText: ocr.rawText,
          darkModeInverted: ocr.darkModeInverted,
        };

        onKeyframeCreated(card);

        if (settings.autoEscalateVision && card.needsVisionReview) {
          onKeyframeUpdated({ ...card, visionStatus: 'loading' });
          try {
            const res = await analyzeFrameWithVision(
              {
                imageBase64: base64,
                mimeType,
                frameHash,
                timestampSec,
                rawOcrText: ocr.rawText,
                ocrConfidence: ocr.averageConfidence,
              },
              settings,
            );
            onKeyframeUpdated({
              ...card,
              provenance: 'vision-ai',
              visionStatus: 'done',
              needsVisionReview: false,
              title: res.title || card.title,
              category: res.category || card.category,
              markdown: res.markdown || card.markdown,
              codeBlocks: Array.isArray(res.codeBlocks) ? res.codeBlocks : [],
              latexBlocks: Array.isArray(res.latexBlocks) ? res.latexBlocks : [],
              ocrConfidence: res.confidence,
            });
          } catch (err) {
            onKeyframeUpdated({
              ...card,
              visionStatus: 'error',
              visionError:
                err instanceof Error ? err.message : 'Auto Vision AI failed',
            });
          }
        }
      } catch (err) {
        setStatusError(
          err instanceof Error ? err.message : 'Failed to capture/OCR video frame.',
        );
      } finally {
        capturingRef.current = false;
        setProcessingOcr(false);
      }
    },
    [onKeyframeCreated, onKeyframeUpdated, sessionId, settings],
  );

  // Periodic frame sampling loop while auto-capture is ON
  useEffect(() => {
    if (!autoCapture || !videoUrl) {
      setDedupState('idle');
      return;
    }

    const intervalMs = Math.max(250, settings.captureIntervalMs || 600);
    const id = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = sampleCanvasRef.current;
      if (!video || !canvas || video.paused || video.ended || video.videoWidth === 0) {
        return;
      }

      const w = 160;
      const h = 90;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const grayscale = downsampleToGrayscale(imageData.data, w, h, 160, 90);
      const decision = dedupRef.current.evaluate({
        grayscale,
        nowMs: Date.now(),
      });

      setDiffScore(decision.diffScore);
      if (decision.status === 'locked') {
        setDedupState('locked');
        void captureAndProcessFrame(video);
      } else if (decision.status === 'settling') {
        setDedupState('settling');
      } else {
        setDedupState('watching');
      }
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [autoCapture, videoUrl, settings.captureIntervalMs, captureAndProcessFrame]);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setVideoUrl(url);
    setFileName(file.name);
    setAutoCapture(false);
    setDiffScore(0);
    setDedupState('idle');
    setStatusError(null);
    dedupRef.current.reset();
    onVideoLoaded?.(file.name.replace(/\.[^.]+$/, ''));
  };

  const handleSnapNow = () => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    setDedupState('locked');
    void captureAndProcessFrame(video);
  };

  const stopRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
    setRecordSecondsLeft(0);
  };

  const handleRecordAudio = () => {
    if (recording) {
      stopRecording();
      return;
    }

    const video = videoRef.current as CapturableVideo | null;
    if (!video || !videoUrl) return;

    const getStream = video.captureStream ?? video.mozCaptureStream;
    if (typeof getStream !== 'function' || typeof MediaRecorder === 'undefined') {
      setStatusError(
        'This browser does not support capturing audio streams from local MP4. Use "Attach Audio" on a card instead.',
      );
      return;
    }

    setStatusError(null);
    let stream: MediaStream;
    try {
      stream = getStream.call(video);
    } catch {
      setStatusError('Unable to capture stream from this video element.');
      return;
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      setStatusError('No audio track detected in the playing video. Play the video first or attach an audio file.');
      return;
    }

    const audioStream = new MediaStream(audioTracks);
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';
    const startSec = video.currentTime;
    const chunks: BlobPart[] = [];

    const recorder = new MediaRecorder(audioStream, { mimeType });
    recorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    recorder.onstop = async () => {
      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size === 0) return;
      try {
        const base64 = await blobToBase64(blob);
        const audioHash = await sha256Hex(new Uint8Array(await blob.arrayBuffer()));
        const res = await transcribeAudioChunk(
          {
            audioBase64: base64,
            mimeType,
            audioHash,
            startSec,
            durationSec: 15,
            languageHint: settings.audioLanguageHint,
          },
          settings,
        );
        onAudioNotesCaptured(startSec, res.segments);
      } catch (err) {
        setStatusError(
          err instanceof Error ? err.message : 'Audio transcription failed.',
        );
      }
    };

    recorder.start();
    setRecording(true);
    setRecordSecondsLeft(15);

    recordTimerRef.current = window.setInterval(() => {
      setRecordSecondsLeft((prev) => {
        if (prev <= 1) {
          stopRecording();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const diffPct = Math.min(100, Math.round(diffScore * 100 * 3));
  const thresholdPct = Math.min(100, Math.round(settings.diffThreshold * 100 * 3));

  const stateBadge =
    dedupState === 'locked'
      ? 'border-[var(--fn-ok-border)] bg-[var(--fn-ok-bg)] text-[var(--fn-ok-text)]'
      : dedupState === 'settling'
        ? 'border-[var(--fn-warn-border)] bg-[var(--fn-warn-bg)] text-[var(--fn-warn-text)]'
        : dedupState === 'watching'
          ? 'border-[var(--fn-border)] bg-[var(--fn-surface-subtle)] text-[var(--fn-text)]'
          : 'border-[var(--fn-border)] bg-[var(--fn-surface-subtle)] text-[var(--fn-text-muted)]';

  return (
    <section className="space-y-2 rounded-lg border border-[var(--fn-border)] bg-[var(--fn-surface)] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--fn-text)] transition hover:bg-[var(--fn-surface-subtle)]">
          <Upload className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{fileName ? 'Change Video' : 'Load Local MP4'}</span>
          <input
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.mkv"
            onChange={handleFileSelected}
            className="hidden"
          />
        </label>

        {fileName && (
          <span className="truncate text-[10.5px] text-[var(--fn-text-muted)]" title={fileName}>
            {fileName}
          </span>
        )}
      </div>

      {videoUrl && (
        <>
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            playsInline
            onEnded={() => {
              setAutoCapture(false);
              setDedupState('idle');
            }}
            className="max-h-48 w-full rounded-md border border-[var(--fn-border)] bg-black"
          />
          <canvas ref={sampleCanvasRef} className="hidden" />

          {/* Capture controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAutoCapture((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                autoCapture
                  ? 'border-[var(--fn-danger-border)] bg-[var(--fn-danger-bg)] text-[var(--fn-danger-text)]'
                  : 'border-[var(--fn-primary)] bg-[var(--fn-primary)] text-[var(--fn-primary-fg)] hover:bg-[var(--fn-primary-hover)]'
              }`}
            >
              {autoCapture ? (
                <>
                  <Pause className="h-3 w-3" />
                  <span>Stop Auto</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  <span>Auto-Capture</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSnapNow}
              disabled={processingOcr}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2 py-1 text-[11px] font-medium text-[var(--fn-text)] transition hover:bg-[var(--fn-surface-subtle)] disabled:opacity-50 cursor-pointer"
            >
              {processingOcr ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Camera className="h-3 w-3" />
              )}
              <span>Snap</span>
            </button>

            <button
              type="button"
              onClick={handleRecordAudio}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                recording
                  ? 'border-[var(--fn-danger-border)] bg-[var(--fn-danger-bg)] text-[var(--fn-danger-text)]'
                  : 'border-[var(--fn-border)] bg-[var(--fn-surface)] text-[var(--fn-text-secondary)] hover:bg-[var(--fn-surface-subtle)] hover:text-[var(--fn-text)]'
              }`}
            >
              {recording ? (
                <>
                  <Square className="h-2.5 w-2.5 fill-current" />
                  <span>Stop ({recordSecondsLeft}s)</span>
                </>
              ) : (
                <>
                  <Mic className="h-3 w-3" />
                  <span>Record 15s</span>
                </>
              )}
            </button>
          </div>

          {/* Live diff meter */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[var(--fn-text-muted)]">
                Diff: <span className="font-mono text-[var(--fn-text)]">{(diffScore * 100).toFixed(1)}%</span>
              </span>
              <span className={`rounded border px-1.5 py-0 font-medium capitalize ${stateBadge}`}>
                {dedupState}
              </span>
            </div>
            <div className="relative h-1 w-full overflow-hidden rounded-full bg-[var(--fn-surface-subtle)]">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  dedupState === 'locked'
                    ? 'bg-emerald-500'
                    : dedupState === 'settling'
                      ? 'bg-amber-500'
                      : 'bg-[var(--fn-primary)]'
                }`}
                style={{ width: `${diffPct}%` }}
              />
              <div
                className="absolute top-0 bottom-0 w-px bg-[var(--fn-text-muted)]"
                style={{ left: `${thresholdPct}%` }}
                title={`Threshold: ${(settings.diffThreshold * 100).toFixed(1)}%`}
              />
            </div>
          </div>
        </>
      )}

      {statusError && (
        <p className="break-words rounded-md border border-[var(--fn-danger-border)] bg-[var(--fn-danger-bg)] px-2 py-1 text-[10.5px] text-[var(--fn-danger-text)]">
          {statusError}
        </p>
      )}
    </section>
  );
});
