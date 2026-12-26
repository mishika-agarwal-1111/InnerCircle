import React from 'react';
import {
  BookOpen,
  FileDown,
  FileSpreadsheet,
  Film,
  Monitor,
  Moon,
  Plus,
  Settings,
  Sun,
  Tv,
} from 'lucide-react';
import type { CaptureSource, StudySession, ThemePreference } from '../../../lib/types';

interface HeaderBarProps {
  sessions: StudySession[];
  activeSessionId: string | null;
  activeMode: CaptureSource;
  themePreference: ThemePreference;
  hasCards: boolean;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onCycleTheme: () => void;
  onExportMarkdown: () => void;
  onExportAnki: () => void;
  onOpenSettings: () => void;
}

const MODE_META: Record<CaptureSource, { label: string; icon: React.ReactNode }> = {
  'youtube-tab': { label: 'YouTube', icon: <Tv className="h-3 w-3" /> },
  'local-mp4': { label: 'Local MP4', icon: <Film className="h-3 w-3" /> },
  'demo-fixture': { label: 'Demo', icon: <BookOpen className="h-3 w-3" /> },
};

const THEME_META: Record<ThemePreference, { title: string; icon: React.ReactNode }> = {
  system: { title: 'Theme: Auto (system)', icon: <Monitor className="h-3.5 w-3.5" /> },
  light: { title: 'Theme: Light', icon: <Sun className="h-3.5 w-3.5" /> },
  dark: { title: 'Theme: Dark', icon: <Moon className="h-3.5 w-3.5" /> },
};

export const HeaderBar: React.FC<HeaderBarProps> = ({
  sessions,
  activeSessionId,
  activeMode,
  themePreference,
  hasCards,
  onSelectSession,
  onNewSession,
  onCycleTheme,
  onExportMarkdown,
  onExportAnki,
  onOpenSettings,
}) => {
  const mode = MODE_META[activeMode];
  const theme = THEME_META[themePreference];

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--fn-border)] bg-[var(--fn-bg)]/95 px-3 py-2.5 backdrop-blur-sm">
      {/* Row 1: Brand + mode tag + actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--fn-primary)] text-[var(--fn-primary-fg)]">
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5"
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
          <span className="truncate text-[13.5px] font-semibold tracking-tight text-[var(--fn-text)]">
            FrameNote
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--fn-border)] bg-[var(--fn-surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--fn-text-secondary)]">
            {mode.icon}
            {mode.label}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onCycleTheme}
            title={`${theme.title} — click to switch`}
            aria-label={theme.title}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] text-[var(--fn-text-secondary)] transition hover:bg-[var(--fn-surface-subtle)] hover:text-[var(--fn-text)] cursor-pointer"
          >
            {theme.icon}
          </button>
          <button
            type="button"
            onClick={onExportMarkdown}
            disabled={!hasCards}
            title="Export Markdown (.md)"
            aria-label="Export Markdown"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2 text-[11px] font-medium text-[var(--fn-text-secondary)] transition hover:bg-[var(--fn-surface-subtle)] hover:text-[var(--fn-text)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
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
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2 text-[11px] font-medium text-[var(--fn-text-secondary)] transition hover:bg-[var(--fn-surface-subtle)] hover:text-[var(--fn-text)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Anki</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Open Settings"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] text-[var(--fn-text-secondary)] transition hover:bg-[var(--fn-surface-subtle)] hover:text-[var(--fn-text)] cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Row 2: Session switcher + New session */}
      <div className="mt-2 flex items-center gap-1.5">
        <select
          value={activeSessionId ?? ''}
          onChange={(e) => onSelectSession(e.target.value)}
          aria-label="Active study session"
          className="h-7 min-w-0 flex-1 truncate rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2 text-[11.5px] text-[var(--fn-text)] outline-none transition focus:border-[var(--fn-border-strong)]"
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
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2 text-[11px] font-medium text-[var(--fn-text)] transition hover:bg-[var(--fn-surface-subtle)] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New</span>
        </button>
      </div>
    </header>
  );
};
