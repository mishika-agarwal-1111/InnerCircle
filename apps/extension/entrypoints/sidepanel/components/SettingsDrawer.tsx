import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { checkWorkerHealth } from '../../../lib/api';
import type { FrameNoteSettings, HealthResponse } from '../../../lib/types';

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
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="FrameNote Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-[360px] flex-col border-l border-slate-800 bg-[#0e1420] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <h2 className="text-[13.5px] font-semibold text-white">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 text-[12px]">
          {/* Prominent Demo Mode toggle */}
          <div className="rounded-xl border border-violet-500/35 bg-gradient-to-br from-violet-950/50 to-slate-900/80 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-violet-200">
                  <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                  <span>Demo Mode (Fixture)</span>
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                  Loads a 4-card DSA/Math lecture with deterministic offline Vision &amp; Hinglish audio fixtures.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.demoMode}
                onClick={() => onToggleDemoMode(!settings.demoMode)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  settings.demoMode ? 'bg-violet-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    settings.demoMode ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Worker Endpoint + Health Check */}
          <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <label
              htmlFor="fn-worker-url"
              className="block text-[11px] font-semibold tracking-wide text-slate-300 uppercase"
            >
              Cloudflare Worker URL
            </label>
            <input
              id="fn-worker-url"
              type="url"
              value={settings.workerBaseUrl}
              onChange={(e) => update('workerBaseUrl', e.target.value)}
              placeholder="http://127.0.0.1:8787"
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11.5px] text-slate-100 outline-none focus:border-sky-500/70"
            />
            <button
              type="button"
              onClick={handleCheckHealth}
              disabled={healthLoading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11.5px] font-medium text-slate-100 transition hover:border-sky-500/50 hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
            >
              {healthLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
              ) : (
                <Activity className="h-3.5 w-3.5 text-sky-400" />
              )}
              <span>{healthLoading ? 'Checking Worker…' : 'Check Health'}</span>
            </button>

            {health && (
              <div className="space-y-1 rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-2 text-[11px] text-emerald-200">
                <div className="flex items-center gap-1.5 font-medium text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Worker Healthy</span>
                </div>
                <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[10.5px] text-slate-300">
                  <span className="text-slate-400">Vision:</span>
                  <span className="truncate font-mono">{health.visionModel}</span>
                  <span className="text-slate-400">STT:</span>
                  <span className="truncate font-mono">{health.sttProvider}</span>
                  <span className="text-slate-400">Cache:</span>
                  <span>
                    {health.cacheEntries} live · {health.fixtureCacheEntries} fixture
                  </span>
                </div>
              </div>
            )}

            {healthError && (
              <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 p-2 text-[11px] text-rose-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span className="break-words">{healthError}</span>
              </div>
            )}
          </section>

          {/* Capture & OCR thresholds */}
          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <h3 className="text-[11px] font-semibold tracking-wide text-slate-300 uppercase">
              Capture &amp; OCR Tuning
            </h3>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="fn-diff" className="text-slate-300">
                  Scene Diff Threshold
                </label>
                <span className="font-mono text-[11px] text-sky-300">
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
                className="w-full accent-sky-400"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="fn-settle" className="text-slate-300">
                  Settle Duration
                </label>
                <span className="font-mono text-[11px] text-sky-300">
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
                className="w-full accent-sky-400"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="fn-conf" className="text-slate-300">
                  Vision Review Threshold
                </label>
                <span className="font-mono text-[11px] text-amber-300">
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
                className="w-full accent-amber-400"
              />
            </div>

            <label className="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
              <span className="text-slate-200">Auto-escalate low confidence to Vision</span>
              <input
                type="checkbox"
                checked={settings.autoEscalateVision}
                onChange={(e) => update('autoEscalateVision', e.target.checked)}
                className="h-4 w-4 rounded accent-violet-500"
              />
            </label>

            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-slate-200">Dark-mode IDE OCR inversion</span>
              <input
                type="checkbox"
                checked={settings.enableDarkModePreprocess}
                onChange={(e) =>
                  update('enableDarkModePreprocess', e.target.checked)
                }
                className="h-4 w-4 rounded accent-sky-500"
              />
            </label>

            <div>
              <label htmlFor="fn-lang" className="mb-1 block text-slate-300">
                Audio Language Hint (Hinglish / English)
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
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11.5px] text-slate-100 outline-none focus:border-sky-500/70"
              >
                <option value="auto">Auto-detect (Hinglish / EN / HI)</option>
                <option value="hi">Hindi / Hinglish (hi)</option>
                <option value="en">English (en)</option>
              </select>
            </div>
          </section>

          {/* Export actions */}
          <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <h3 className="text-[11px] font-semibold tracking-wide text-slate-300 uppercase">
              Export Study Sheet
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExportMarkdown}
                disabled={!hasCards}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-sky-500/35 bg-sky-500/15 px-2.5 py-2 text-[11.5px] font-medium text-sky-200 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Markdown (.md)</span>
              </button>
              <button
                type="button"
                onClick={onExportAnki}
                disabled={!hasCards}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-2 text-[11.5px] font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Anki (.csv)</span>
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
