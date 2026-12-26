import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Monitor,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { checkWorkerHealth } from '../../../lib/api';
import type {
  FrameNoteSettings,
  HealthResponse,
  ThemePreference,
} from '../../../lib/types';

interface SettingsDrawerProps {
  open: boolean;
  settings: FrameNoteSettings;
  hasCards: boolean;
  onClose: () => void;
  onChange: (next: FrameNoteSettings) => void;
  onToggleDemoMode: (enabled: boolean) => void;
  onExportMarkdown: () => void;
  onExportAnki: () => void;
}

const THEME_OPTIONS: Array<{ id: ThemePreference; label: string; icon: React.ReactNode }> = [
  { id: 'system', label: 'Auto', icon: <Monitor className="h-3.5 w-3.5" /> },
  { id: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
  { id: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
];

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  settings,
  hasCards,
  onClose,
  onChange,
  onToggleDemoMode,
  onExportMarkdown,
  onExportAnki,
}) => {
  const [healthLoading, setHealthLoading] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  if (!open) return null;

  const update = <K extends keyof FrameNoteSettings>(
    key: K,
    value: FrameNoteSettings[K],
  ) => {
    onChange({ ...settings, [key]: value });
  };

  const handleCheckHealth = async () => {
    setHealthLoading(true);
    setHealthError(null);
    setHealth(null);
    try {
      const res = await checkWorkerHealth(settings.workerBaseUrl);
      setHealth(res);
    } catch (err) {
      setHealthError(
        err instanceof Error ? err.message : 'Unable to reach worker endpoint',
      );
    } finally {
      setHealthLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="FrameNote Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-[340px] flex-col border-l border-[var(--fn-border)] bg-[var(--fn-surface)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--fn-border)] px-4 py-3">
          <h2 className="text-[13.5px] font-semibold text-[var(--fn-text)]">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="rounded-md p-1 text-[var(--fn-text-muted)] transition hover:bg-[var(--fn-surface-subtle)] hover:text-[var(--fn-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 text-[12px]">
          {/* Appearance (Auto / Light / Dark) */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-medium tracking-wide text-[var(--fn-text-muted)] uppercase">
              Appearance
            </h3>
            <div className="grid grid-cols-3 gap-1 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface-subtle)] p-1">
              {THEME_OPTIONS.map((opt) => {
                const active = (settings.theme ?? 'system') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update('theme', opt.id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-[11.5px] font-medium transition cursor-pointer ${
                      active
                        ? 'border border-[var(--fn-border)] bg-[var(--fn-surface)] text-[var(--fn-text)] shadow-xs'
                        : 'border border-transparent text-[var(--fn-text-secondary)] hover:text-[var(--fn-text)]'
                    }`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Demo Mode toggle */}
          <section className="rounded-lg border border-[var(--fn-border)] bg-[var(--fn-surface-subtle)]/60 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium text-[var(--fn-text)]">
                  Demo Mode
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--fn-text-muted)]">
                  Loads a 4-card DSA/Math lecture with offline fixtures.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.demoMode}
                onClick={() => onToggleDemoMode(!settings.demoMode)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  settings.demoMode
                    ? 'border-[var(--fn-primary)] bg-[var(--fn-primary)]'
                    : 'border-[var(--fn-border-strong)] bg-[var(--fn-surface-hover)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full shadow-xs transition-transform ${
                    settings.demoMode
                      ? 'translate-x-4 bg-[var(--fn-primary-fg)]'
                      : 'translate-x-0.5 bg-[var(--fn-surface)]'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Worker Endpoint + Health Check */}
          <section className="space-y-2 rounded-lg border border-[var(--fn-border)] bg-[var(--fn-bg)] p-3">
            <label
              htmlFor="fn-worker-url"
              className="block text-[11px] font-medium tracking-wide text-[var(--fn-text-muted)] uppercase"
            >
              Cloudflare Worker URL
            </label>
            <input
              id="fn-worker-url"
              type="url"
              value={settings.workerBaseUrl}
              onChange={(e) => update('workerBaseUrl', e.target.value)}
              placeholder="http://127.0.0.1:8787"
              className="w-full rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--fn-text)] outline-none focus:border-[var(--fn-border-strong)]"
            />
            <button
              type="button"
              onClick={handleCheckHealth}
              disabled={healthLoading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--fn-text)] transition hover:bg-[var(--fn-surface-subtle)] disabled:opacity-60 cursor-pointer"
            >
              {healthLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Activity className="h-3.5 w-3.5 text-[var(--fn-text-secondary)]" />
              )}
              <span>{healthLoading ? 'Checking…' : 'Check Health'}</span>
            </button>

            {health && (
              <div className="space-y-1 rounded-md border border-[var(--fn-ok-border)] bg-[var(--fn-ok-bg)] p-2 text-[11px] text-[var(--fn-ok-text)]">
                <div className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Connected</span>
                </div>
                <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[10.5px] opacity-90">
                  <span>Vision:</span>
                  <span className="truncate font-mono">{health.visionModel}</span>
                  <span>STT:</span>
                  <span className="truncate font-mono">{health.sttProvider}</span>
                  <span>Cache:</span>
                  <span>
                    {health.cacheEntries} live · {health.fixtureCacheEntries} fixture
                  </span>
                </div>
              </div>
            )}

            {healthError && (
              <div className="flex items-start gap-1.5 rounded-md border border-[var(--fn-danger-border)] bg-[var(--fn-danger-bg)] p-2 text-[11px] text-[var(--fn-danger-text)]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="break-words">{healthError}</span>
              </div>
            )}
          </section>

          {/* Capture & OCR thresholds */}
          <section className="space-y-3 rounded-lg border border-[var(--fn-border)] bg-[var(--fn-bg)] p-3">
            <h3 className="text-[11px] font-medium tracking-wide text-[var(--fn-text-muted)] uppercase">
              Capture &amp; OCR
            </h3>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="fn-diff" className="text-[var(--fn-text-secondary)]">
                  Scene Diff Threshold
                </label>
                <span className="font-mono text-[11px] text-[var(--fn-text)]">
                  {(settings.diffThreshold * 100).toFixed(1)}%
                </span>
              </div>
              <input
                id="fn-diff"
                type="range"
                min={0.01}
                max={0.2}
                step={0.005}
                value={settings.diffThreshold}
                onChange={(e) => update('diffThreshold', Number(e.target.value))}
                className="w-full accent-[var(--fn-primary)]"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="fn-settle" className="text-[var(--fn-text-secondary)]">
                  Settle Duration
                </label>
                <span className="font-mono text-[11px] text-[var(--fn-text)]">
                  {(settings.settleDurationMs / 1000).toFixed(1)}s
                </span>
              </div>
              <input
                id="fn-settle"
                type="range"
                min={400}
                max={4000}
                step={200}
                value={settings.settleDurationMs}
                onChange={(e) => update('settleDurationMs', Number(e.target.value))}
                className="w-full accent-[var(--fn-primary)]"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="fn-conf" className="text-[var(--fn-text-secondary)]">
                  Vision Review Threshold
                </label>
                <span className="font-mono text-[11px] text-[var(--fn-text)]">
                  {settings.visionConfidenceThreshold}%
                </span>
              </div>
              <input
                id="fn-conf"
                type="range"
                min={30}
                max={95}
                step={5}
                value={settings.visionConfidenceThreshold}
                onChange={(e) =>
                  update('visionConfidenceThreshold', Number(e.target.value))
                }
                className="w-full accent-[var(--fn-primary)]"
              />
            </div>

            <label className="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
              <span className="text-[var(--fn-text-secondary)]">Auto-escalate to Vision AI</span>
              <input
                type="checkbox"
                checked={settings.autoEscalateVision}
                onChange={(e) => update('autoEscalateVision', e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--fn-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[var(--fn-text-secondary)]">Dark-mode IDE inversion</span>
              <input
                type="checkbox"
                checked={settings.enableDarkModePreprocess}
                onChange={(e) =>
                  update('enableDarkModePreprocess', e.target.checked)
                }
                className="h-3.5 w-3.5 rounded accent-[var(--fn-primary)]"
              />
            </label>

            <div>
              <label htmlFor="fn-lang" className="mb-1 block text-[var(--fn-text-secondary)]">
                Audio Language Hint
              </label>
              <select
                id="fn-lang"
                value={settings.audioLanguageHint}
                onChange={(e) =>
                  update(
                    'audioLanguageHint',
                    e.target.value as FrameNoteSettings['audioLanguageHint'],
                  )
                }
                className="w-full rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2.5 py-1.5 text-[11.5px] text-[var(--fn-text)] outline-none focus:border-[var(--fn-border-strong)]"
              >
                <option value="auto">Auto-detect (Hinglish / EN / HI)</option>
                <option value="hi">Hindi / Hinglish (hi)</option>
                <option value="en">English (en)</option>
              </select>
            </div>
          </section>

          {/* Export actions */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-medium tracking-wide text-[var(--fn-text-muted)] uppercase">
              Export
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExportMarkdown}
                disabled={!hasCards}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2.5 py-2 text-[11.5px] font-medium text-[var(--fn-text)] transition hover:bg-[var(--fn-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Markdown</span>
              </button>
              <button
                type="button"
                onClick={onExportAnki}
                disabled={!hasCards}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--fn-border)] bg-[var(--fn-surface)] px-2.5 py-2 text-[11.5px] font-medium text-[var(--fn-text)] transition hover:bg-[var(--fn-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Anki CSV</span>
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
