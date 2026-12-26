import React from 'react';
import {
  FileDown,
  FileSpreadsheet,
  Film,
  Plus,
  Settings,
  Sparkles,
  Tv,
} from 'lucide-react';
import type { CaptureSource, StudySession } from '../../../lib/types';

interface HeaderBarProps {
  sessions: StudySession[];
  activeSessionId: string | null;
  activeMode: CaptureSource;
  hasCards: boolean;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onExportMarkdown: () => void;
  onExportAnki: () => void;
  onOpenSettings: () => void;
}

const MODE_META: Record<
  CaptureSource,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  'youtube-tab': {
    label: 'YouTube',
    badgeClass: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
    icon: <Tv className="h-3 w-3" />,
  },
  'local-mp4': {
    label: 'Local MP4',
    badgeClass: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
    icon: <Film className="h-3 w-3" />,
  },
  'demo-fixture': {
    label: 'Demo',
    badgeClass: 'border-violet-500/35 bg-violet-500/15 text-violet-300',
    icon: <Sparkles className="h-3 w-3" />,
  },
};

export const HeaderBar: React.FC<HeaderBarProps> = ({
  sessions,
  activeSessionId,
  activeMode,
  hasCards,
  onSelectSession,
  onNewSession,
  onExportMarkdown,
  onExportAnki,
  onOpenSettings,
}) => {
  const mode = MODE_META[activeMode];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0b0f17]/95 px-3 py-2.5 backdrop-blur-md">
      {/* Row 1: Brand + Mode pill + Actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-violet-600 shadow-sm shadow-sky-500/20">
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4 text-white"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="14" rx="2" />
              <path d="M8 9h8M8 13h5" />
            </svg>
          </div>
          <span className="truncate text-[14px] font-semibold tracking-tight text-white">
            FrameNote
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${mode.badgeClass}`}
          >
            {mode.icon}
            {mode.label}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onExportMarkdown}
            disabled={!hasCards}
            title="Export Markdown (.md)"
            aria-label="Export Markdown"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-700/70 bg-slate-800/70 px-2 text-[11px] font-medium text-slate-200 transition hover:border-sky-500/50 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>MD</span>
          </button>
          <button
            type="button"
            onClick={onExportAnki}
            disabled={!hasCards}
            title="Export Anki CSV (.csv)"
            aria-label="Export Anki CSV"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-700/70 bg-slate-800/70 px-2 text-[11px] font-medium text-slate-200 transition hover:border-emerald-500/50 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Anki</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Open Settings"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700/70 bg-slate-800/70 text-slate-300 transition hover:border-slate-500 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Row 2: Session switcher + New Session */}
      <div className="mt-2 flex items-center gap-1.5">
        <select
          value={activeSessionId ?? ''}
          onChange={(e) => onSelectSession(e.target.value)}
          aria-label="Active study session"
          className="h-7 min-w-0 flex-1 truncate rounded-md border border-slate-700/80 bg-slate-900/90 px-2 text-[11.5px] text-slate-200 outline-none transition focus:border-sky-500/60"
        >
          {sessions.length === 0 ? (
            <option value="">No session yet</option>
          ) : (
            sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.cards.length})
              </option>
            ))
          )}
        </select>
        <button
          type="button"
          onClick={onNewSession}
          title="New Study Session"
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/15 px-2 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/25 hover:text-sky-200 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New</span>
        </button>
      </div>
    </header>
  );
};
