import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  Loader2,
  Mic,
  Play,
  Sparkles,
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
    label: 'Local OCR',
    className: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  },
  'vision-ai': {
    label: 'Vision AI',
    className: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  edited: {
    label: 'Edited',
    className: 'border-indigo-500/35 bg-indigo-500/15 text-indigo-300',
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
        className: 'border-sky-500/25 bg-sky-500/10 text-sky-300',
      };
    case 'sarvam-ai':
      return {
        label: 'Sarvam',
        className: 'border-amber-500/25 bg-amber-500/10 text-amber-300',
      };
    case 'demo-fixture':
      return {
        label: 'Demo',
        className: 'border-violet-500/25 bg-violet-500/10 text-violet-300',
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
      className={`min-w-0 overflow-hidden rounded-xl border bg-[#111827] shadow-sm transition-colors ${
        card.needsVisionReview
          ? 'border-amber-500/45 shadow-amber-950/20'
          : 'border-slate-800/90 hover:border-slate-700'
      }`}
    >
      {/* Thumbnail + Timestamp + Badges */}
      <div className="relative border-b border-slate-800/80 bg-slate-950">
        <button
          type="button"
          onClick={() => onSeek(card.timestampSec)}
          className="group relative block w-full overflow-hidden text-left cursor-pointer"
          title={`Jump to ${ts}`}
        >
          <img
            src={card.thumbnailDataUrl}
            alt={card.title}
            className="h-36 w-full object-cover object-center transition-transform duration-200 group-hover:scale-[1.015]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25" />

          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[11px] font-semibold text-white backdrop-blur-sm transition group-hover:bg-sky-600">
            <Play className="h-2.5 w-2.5 fill-current" />
            Jump to {ts}
          </span>

          <span className="absolute top-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-200 uppercase backdrop-blur-sm">
            {card.category}
          </span>

          <div className="absolute right-2 bottom-2 left-2 flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium backdrop-blur-sm ${prov.className}`}
            >
              {prov.label}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium backdrop-blur-sm ${
                card.needsVisionReview
                  ? 'border-amber-500/45 bg-amber-950/85 text-amber-300'
                  : 'border-slate-600/60 bg-slate-900/80 text-slate-300'
              }`}
            >
              {card.needsVisionReview && <AlertTriangle className="h-2.5 w-2.5" />}
              {confPct}%{card.needsVisionReview ? ' · Review' : ''}
            </span>
            {card.visionStatus === 'loading' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/50 bg-violet-950/85 px-2 py-0.5 text-[10px] font-medium text-violet-200 backdrop-blur-sm animate-pulse">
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
              <label className="mb-1 block text-[10.5px] font-medium text-slate-400">
                Title
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[12.5px] text-white outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-medium text-slate-400">
                Markdown (Code &amp; LaTeX)
              </label>
              <textarea
                rows={6}
                value={editMarkdown}
                onChange={(e) => setEditMarkdown(e.target.value)}
                className="w-full resize-y rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11.5px] leading-relaxed text-slate-100 outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-medium text-slate-400">
                Hinglish Audio Notes (one per line)
              </label>
              <textarea
                rows={3}
                value={editAudioText}
                onChange={(e) => setEditAudioText(e.target.value)}
                placeholder="Teacher's Hinglish explanation..."
                className="w-full resize-y rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-slate-100 outline-none focus:border-sky-500"
              />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-500 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-400 cursor-pointer"
              >
                <Check className="h-3 w-3" />
                Save
              </button>
            </div>
          </div>
        ) : (
          <>
            <h3 className="break-words text-[13.5px] font-semibold leading-snug text-white">
              {card.title || 'Untitled Frame'}
            </h3>

            <MathMarkdown content={card.markdown} />
            {extraMarkdown && <MathMarkdown content={extraMarkdown} />}

            {/* Hinglish Audio Notes */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                  <Mic className="h-3 w-3 text-violet-400" />
                  <span>Hinglish Audio Notes</span>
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
                    className="inline-flex items-center gap-1 rounded border border-violet-500/30 bg-violet-500/10 px-1.5 py-0.5 text-[10.5px] font-medium text-violet-300 transition hover:bg-violet-500/20 disabled:opacity-50 cursor-pointer"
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
                <p className="mb-1.5 break-words rounded border border-rose-500/30 bg-rose-950/40 px-2 py-1 text-[10.5px] text-rose-200">
                  {audioError}
                </p>
              )}

              {card.audioNotes.length === 0 ? (
                <p className="text-[11px] italic text-slate-500">
                  No audio notes attached yet. Attach a clip or record from MP4.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {card.audioNotes.map((note, idx) => {
                    const badge = providerBadge(note.provider);
                    return (
                      <li
                        key={`${idx}-${note.startSec}`}
                        className="text-[11.5px] leading-snug text-slate-300"
                      >
                        <div className="mb-0.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSeek(note.startSec)}
                            className="font-mono text-[10px] text-sky-400 hover:underline cursor-pointer"
                          >
                            {formatTimestamp(note.startSec)}–{formatTimestamp(note.endSec)}
                          </button>
                          <span
                            className={`rounded border px-1 py-0 text-[9.5px] font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="break-words text-slate-200">{note.text}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Inline Vision error */}
            {card.visionStatus === 'error' && card.visionError && (
              <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/35 bg-rose-950/35 px-2.5 py-1.5 text-[11px] text-rose-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span className="min-w-0 break-words">{card.visionError}</span>
              </div>
            )}

            {/* Human Review Gate action bar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-800/80 pt-2">
              <button
                type="button"
                onClick={handleRetryVision}
                disabled={card.visionStatus === 'loading'}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition disabled:opacity-60 cursor-pointer ${
                  card.needsVisionReview
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-violet-500/35 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20'
                }`}
              >
                {card.visionStatus === 'loading' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                <span>
                  {card.visionStatus === 'loading'
                    ? 'Upgrading…'
                    : 'Retry with Vision'}
                </span>
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleStartEdit}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-800/70 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white cursor-pointer"
                >
                  <Edit3 className="h-3 w-3" />
                  <span>Edit</span>
                </button>

                {confirmDelete ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-500 cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-md border border-slate-700 px-1.5 py-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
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
                    className="inline-flex items-center justify-center rounded-md border border-slate-700/80 bg-slate-800/70 p-1 text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-950/50 hover:text-rose-300 cursor-pointer"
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
