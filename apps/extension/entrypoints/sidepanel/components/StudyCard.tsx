import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  analyzeFrameWithVision,
  sha256Hex,
  stripDataUrlPrefix,
  transcribeAudioChunk,
} from '../../../lib/api';
import { deleteFrameImage, getFrameImage } from '../../../lib/storage';
import type {
  AudioNoteSegment,
  FrameNoteSettings,
  StudyCard as StudyCardType,
} from '../../../lib/types';
import { formatTimestamp } from './exporter';
import { MathMarkdown } from './MathMarkdown';

interface StudyCardProps {
  card: StudyCardType;
  settings: FrameNoteSettings;
  onSeek: (timestampSec: number) => void;
  onUpdateCard: (updated: StudyCardType) => void;
  onDeleteCard: (cardId: string) => void;
}

const PROVENANCE_STYLES: Record<
  StudyCardType['provenance'],
  { label: string; className: string }
> = {
  'local-ocr': {
    label: 'OCR',
    className: 'border-white/25 bg-black/65 text-zinc-200',
  },
  'vision-ai': {
    label: 'Vision',
    className: 'border-white/30 bg-black/70 text-white',
  },
  edited: {
    label: 'Edited',
    className: 'border-white/25 bg-black/65 text-zinc-100',
  },
};

function providerBadge(provider: AudioNoteSegment['provider']): {
  label: string;
  className: string;
} {
  switch (provider) {
    case 'cloudflare-whisper':
      return {
        label: 'Whisper',
        className: 'border-[var(--fn-border)] bg-[var(--fn-surface)] text-[var(--fn-text-secondary)]',
      };
    case 'sarvam-ai':
      return {
        label: 'Sarvam',
        className: 'border-[var(--fn-border)] bg-[var(--fn-surface)] text-[var(--fn-text-secondary)]',
      };
    case 'demo-fixture':
      return {
        label: 'Demo',
        className: 'border-[var(--fn-border)] bg-[var(--fn-surface)] text-[var(--fn-text-secondary)]',
      };
  }
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export const StudyCard: React.FC<StudyCardProps> = ({
  card,
  settings,
  onSeek,
  onUpdateCard,
  onDeleteCard,
}) => {
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(card.title);
  const [editMarkdown, setEditMarkdown] = useState(card.markdown);
  const [editAudioText, setEditAudioText] = useState(
    card.audioNotes.map((n) => n.text).join('\n'),
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const prov = PROVENANCE_STYLES[card.provenance];
  const confPct = Math.round(
    Math.max(0, Math.min(100, Number.isFinite(card.ocrConfidence) ? card.ocrConfidence : 0)),
  );
  const ts = formatTimestamp(card.timestampSec);

  // Only render standalone latexBlocks / codeBlocks if not already embedded in card.markdown
  const extraMarkdown = useMemo(() => {
    const mdNorm = normalizeText(card.markdown || '');
    const parts: string[] = [];

    for (const expr of card.latexBlocks || []) {
      const trimmed = expr.trim();
      if (!trimmed) continue;
      if (!mdNorm.includes(normalizeText(trimmed))) {
        parts.push(
          trimmed.startsWith('$$') && trimmed.endsWith('$$')
            ? trimmed
            : `$$\n${trimmed}\n$$`,
        );
      }
    }

    for (const block of card.codeBlocks || []) {
      const code = block.code.trim();
      if (!code) continue;
      if (!mdNorm.includes(normalizeText(code))) {
        parts.push(`\`\`\`${block.language || 'text'}\n${block.code}\n\`\`\``);
      }
    }

    return parts.join('\n\n');
  }, [card.markdown, card.latexBlocks, card.codeBlocks]);

  const handleRetryVision = async () => {
    onUpdateCard({
      ...card,
      visionStatus: 'loading',
      visionError: undefined,
    });

    try {
      const storedDataUrl = (await getFrameImage(card.imageKey)) ?? card.thumbnailDataUrl;
      const { base64, mimeType } = stripDataUrlPrefix(storedDataUrl);
      const res = await analyzeFrameWithVision(
        {
          imageBase64: base64,
          mimeType,
          frameHash: card.frameHash,
          timestampSec: card.timestampSec,
          rawOcrText: card.rawOcrText,
          ocrConfidence: card.ocrConfidence,
          bypassCache: true,
        },
        settings,
      );

      onUpdateCard({
        ...card,
        provenance: 'vision-ai',
        visionStatus: 'done',
        visionError: undefined,
        needsVisionReview: false,
        title: res.title || card.title,
        category: res.category || card.category,
        markdown: res.markdown || card.markdown,
        codeBlocks: Array.isArray(res.codeBlocks) ? res.codeBlocks : [],
        latexBlocks: Array.isArray(res.latexBlocks) ? res.latexBlocks : [],
        ocrConfidence: res.confidence,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Vision AI worker is unreachable.';
      onUpdateCard({
        ...card,
        visionStatus: 'error',
        visionError: msg,
      });
    }
  };

  const handleStartEdit = () => {
    setEditTitle(card.title);
    setEditMarkdown(card.markdown);
    setEditAudioText(card.audioNotes.map((n) => n.text).join('\n'));
    setEditing(true);
  };

  const handleSaveEdit = () => {
    const editedLines = editAudioText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const updatedAudioNotes: AudioNoteSegment[] = editedLines.map((text, idx) => {
      const existing = card.audioNotes[idx];
      if (existing) {
        return { ...existing, text };
      }
      return {
        startSec: card.timestampSec,
        endSec: card.timestampSec + 15,
        text,
        provider: card.audioNotes[0]?.provider ?? 'demo-fixture',
      };
    });

    onUpdateCard({
      ...card,
      title: editTitle.trim() || card.title,
      markdown: editMarkdown,
      audioNotes: updatedAudioNotes,
      provenance: 'edited',
      needsVisionReview: false,
      visionError: undefined,
    });
    setEditing(false);
  };

  const handleDelete = async () => {
    try {
      await deleteFrameImage(card.imageKey);
    } catch {
      // Ignore storage cleanup failures on delete
    }
    onDeleteCard(card.id);
  };

  const handleAudioFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAudioBusy(true);
    setAudioError(null);
    try {
      const buf = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(buf);
      const audioHash = await sha256Hex(new Uint8Array(buf));
      const res = await transcribeAudioChunk(
        {
          audioBase64: base64,
          mimeType: file.type || 'audio/mpeg',
          audioHash,
          startSec: card.timestampSec,
          languageHint: settings.audioLanguageHint,
        },
        settings,
      );

      onUpdateCard({
        ...card,
        audioNotes: [...card.audioNotes, ...res.segments],
      });
    } catch (err) {
      setAudioError(
        err instanceof Error ? err.message : 'Failed to transcribe audio file.',
      );
    } finally {
      setAudioBusy(false);
    }
  };

  return (
    <article
      className={`min-w-0 overflow-hidden rounded-lg border bg-[var(--fn-surface)] transition-colors ${
        card.needsVisionReview
          ? 'border-[var(--fn-warn-border)]'
          : 'border-[var(--fn-border)] hover:border-[var(--fn-border-strong)]'
      }`}
    >
      {/* Thumbnail + Timestamp + Badges */}
      <div className="relative border-b border-[var(--fn-border)] bg-zinc-950">
        <button
          type="button"
          onClick={() => onSeek(card.timestampSec)}
          className="group relative block w-full overflow-hidden text-left cursor-pointer"
          title={`Jump to ${ts}`}
        >
          <img
            src={card.thumbnailDataUrl}
            alt={card.title}
            className="h-36 w-full object-cover object-center transition-transform duration-200 group-hover:scale-[1.01]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20" />

          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-white backdrop-blur-sm transition group-hover:bg-white group-hover:text-zinc-950">
            <Play className="h-2.5 w-2.5 fill-current" />
            {ts}
          </span>

          <span className="absolute top-2 right-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 uppercase backdrop-blur-sm">
            {card.category}
          </span>

          <div className="absolute right-2 bottom-2 left-2 flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium backdrop-blur-sm ${prov.className}`}
            >
              {prov.label}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium backdrop-blur-sm ${
                card.needsVisionReview
                  ? 'border-amber-400/50 bg-amber-950/85 text-amber-200'
                  : 'border-white/20 bg-black/65 text-zinc-200'
              }`}
            >
              {card.needsVisionReview && <AlertTriangle className="h-2.5 w-2.5" />}
              {confPct}%{card.needsVisionReview ? ' · Review' : ''}
            </span>
            {card.visionStatus === 'loading' && (
              <span className="inline-flex items-center gap-1 rounded border border-white/30 bg-black/80 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm animate-pulse">
                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                Updating…
              </span>
            )}
          </div>
        </button>
      </div>

      {/* Body */}
      <div className="min-w-0 space-y-2.5 p-3">
        {editing ? (
          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-[10.5px] font-medium text-[var(--fn-text-muted)]">
                Title
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-md border border-[var(--fn-border)] bg-[var(--fn-bg)] px-2.5 py-1.5 text-[12.5px] text-[var(--fn-text)] outline-none focus:border-[var(--fn-border-strong)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-medium text-[var(--fn-text-muted)]">
                Markdown (Code &amp; LaTeX)
              </label>
              <textarea
                rows={6}
                value={editMarkdown}
                onChange={(e) => setEditMarkdown(e.target.value)}
                className="w-full resize-y rounded-md border border-[var(--fn-border)] bg-[var(--fn-bg)] px-2.5 py-1.5 font-mono text-[11.5px] leading-relaxed text-[var(--fn-text)] outline-none focus:border-[var(--fn-border-strong)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-medium text-[var(--fn-text-muted)]">
                Audio Notes (one per line)
              </label>
              <textarea
                rows={3}
                value={editAudioText}
                onChange={(e) => setEditAudioText(e.target.value)}
                placeholder="Teacher's Hinglish explanation..."
                className="w-full resize-y rounded-md border border-[var(--fn-border)] bg-[var(--fn-bg)] px-2.5 py-1.5 text-[11.5px] leading-relaxed text-[var(--fn-text)] outline-none focus:border-[var(--fn-border-strong)]"
              />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--fn-text-secondary)] hover:bg-[var(--fn-surface-subtle)] hover:text-[var(--fn-text)] cursor-pointer"
              >
                <X className="h-3 w-3" />
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1 rounded-md bg-[var(--fn-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--fn-primary-fg)] hover:bg-[var(--fn-primary-hover)] cursor-pointer"
              >
                <Check className="h-3 w-3" />
                Save
              </button>
            </div>
          </div>
        ) : (
          <>
            <h3 className="break-words text-[13.5px] font-semibold leading-snug text-[var(--fn-text)]">
              {card.title || 'Untitled Frame'}
            </h3>

            <MathMarkdown content={card.markdown} />
            {extraMarkdown && <MathMarkdown content={extraMarkdown} />}

            {/* Audio Notes */}
            <div className="rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface-subtle)]/55 p-2.5">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--fn-text-secondary)]">
                  <Mic className="h-3 w-3" />
                  <span>Audio Notes</span>
                </div>
                <div>
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.webm"
                    onChange={handleAudioFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    disabled={audioBusy}
                    className="inline-flex items-center gap-1 rounded border border-[var(--fn-border)] bg-[var(--fn-surface)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--fn-text-secondary)] transition hover:bg-[var(--fn-surface-hover)] hover:text-[var(--fn-text)] disabled:opacity-50 cursor-pointer"
                  >
                    {audioBusy ? (
                      <>
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        <span>Transcribing…</span>
                      </>
                    ) : (
                      <span>Attach Audio</span>
                    )}
                  </button>
                </div>
              </div>

              {audioError && (
                <p className="mb-1.5 break-words rounded border border-[var(--fn-danger-border)] bg-[var(--fn-danger-bg)] px-2 py-1 text-[10.5px] text-[var(--fn-danger-text)]">
                  {audioError}
                </p>
              )}

              {card.audioNotes.length === 0 ? (
                <p className="text-[11px] text-[var(--fn-text-muted)]">
                  No audio attached.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {card.audioNotes.map((note, idx) => {
                    const badge = providerBadge(note.provider);
                    return (
                      <li
                        key={`${idx}-${note.startSec}`}
                        className="text-[11.5px] leading-snug text-[var(--fn-text-secondary)]"
                      >
                        <div className="mb-0.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSeek(note.startSec)}
                            className="font-mono text-[10px] text-[var(--fn-text-muted)] hover:text-[var(--fn-text)] hover:underline cursor-pointer"
                          >
                            {formatTimestamp(note.startSec)}–{formatTimestamp(note.endSec)}
                          </button>
                          <span
                            className={`rounded border px-1 py-0 text-[9.5px] font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="break-words text-[var(--fn-text)]">{note.text}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Inline Vision error */}
            {card.visionStatus === 'error' && card.visionError && (
              <div className="flex items-start gap-1.5 rounded-md border border-[var(--fn-danger-border)] bg-[var(--fn-danger-bg)] px-2.5 py-1.5 text-[11px] text-[var(--fn-danger-text)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 break-words">{card.visionError}</span>
              </div>
            )}

            {/* Human Review Gate action bar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--fn-border)] pt-2">
              <button
                type="button"
                onClick={handleRetryVision}
                disabled={card.visionStatus === 'loading'}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition disabled:opacity-60 cursor-pointer ${
                  card.needsVisionReview
                    ? 'border-[var(--fn-warn-border)] bg-[var(--fn-warn-bg)] text-[var(--fn-warn-text)] hover:opacity-90'
                    : 'border-[var(--fn-border)] bg-[var(--fn-surface)] text-[var(--fn-text-secondary)] hover:bg-[var(--fn-surface-subtle)] hover:text-[var(--fn-text)]'
                }`}
              >
                {card.visionStatus === 'loading' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                <span>
                  {card.visionStatus === 'loading'
                    ? 'Updating…'
                    : 'Retry with Vision'}
                </span>
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleStartEdit}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2 py-1 text-[11px] font-medium text-[var(--fn-text-secondary)] transition hover:bg-[var(--fn-surface-subtle)] hover:text-[var(--fn-text)] cursor-pointer"
                >
                  <Edit3 className="h-3 w-3" />
                  <span>Edit</span>
                </button>

                {confirmDelete ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-500 cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-md border border-[var(--fn-border)] px-1.5 py-1 text-[11px] text-[var(--fn-text-secondary)] hover:text-[var(--fn-text)] cursor-pointer"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    title="Delete card"
                    aria-label="Delete card"
                    className="inline-flex items-center justify-center rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] p-1 text-[var(--fn-text-muted)] transition hover:border-[var(--fn-danger-border)] hover:bg-[var(--fn-danger-bg)] hover:text-[var(--fn-danger-text)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </article>
  );
};
