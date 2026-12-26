# FrameNote

Visual-first Chrome Manifest V3 Side Panel extension (plus offline local MP4 mode) and Cloudflare Workers AI backend that turns coding, DSA, and math lectures in English or Hinglish into synchronized, copyable visual study sheets.

## Features

- **Visual-First Capture (YouTube & Local MP4):** Captures active YouTube lecture tabs via `captureVisibleTab` routed into an MV3 Offscreen Document (no CORS-tainted canvas) and crops strictly to the `<video>` bounding rect. Includes a 100% offline HTML5 `<video>` Local MP4 uploader.
- **Zero-Token Deduplication:** `160×90` grayscale diffing with localized change sensitivity, a `1.6s` settle window, and an `8s` continuous-typing cap so cursor blinks are skipped while live code edits capture cleanly.
- **Progressive In-Place Card Updates:** Updates the active code/math card in-place as the instructor adds lines or steps (preserving card IDs, Hinglish audio notes, and manual user edits).
- **Auto-Stop on Video Change/Close:** Automatically stops capture if the video tab closes, switches tabs, navigates to a different video, loses the `<video>` element, or finishes playing.
- **Tiered OCR & Vision Pipeline:**
  - **Tier 1 (Local CPU, ₹0):** Bundled `Tesseract.js` v7 WASM with Rec.709 grayscale, dark-mode IDE color inversion, contrast stretch, IDE chrome stripping, and language detection.
  - **Tier 2 (Cloud Vision AI):** Automatic multimodal cascade on Cloudflare Workers AI (`@cf/google/gemma-4-26b-a4b-it` → `@cf/meta/llama-4-scout-17b-16e-instruct` → `@cf/meta/llama-3.2-11b-vision-instruct`) with strict verbatim transcription and LaTeX JSON escape repair.
- **Hinglish Audio Sync:** Attach clipped audio files or record 15s segments from local MP4s via `@cf/openai/whisper-large-v3-turbo` (or optional Sarvam AI `saarika:v2` when `SARVAM_API_KEY` is set).
- **Minimalist Adaptive UI:** Paper-and-ink light mode and neutral graphite dark mode that automatically follows your system/browser theme (`Auto` / `Light` / `Dark`).
- **Human Review Gate, Persistence & Export:** Clickable `"MM:SS"` timestamp jump, inline editing, cache-bypassing `Retry with Vision`, durable IndexedDB + `chrome.storage.local` storage, **Markdown (`.md`)** and **Anki (`.csv`)** export, and offline **Demo Mode**.

## Quick Install (GitHub Releases — No Terminal Required)

1. Open the [Releases](https://github.com/mishika-agarwal-1111/InnerCircle/releases) page and download the latest `framenote-chrome-mv3-v*.zip`.
2. Unzip the downloaded archive to a folder.
3. Open Chrome and navigate to `chrome://extensions`.
4. Enable **Developer mode** (top right).
5. Click **Load unpacked** and select the unzipped folder containing `manifest.json`.
6. Click the **FrameNote** icon in the toolbar to open the Side Panel, then open any YouTube lecture or click **Load Demo Lecture**.

## Architecture

```text
framenote/
├── apps/
│   ├── extension/   # Chrome MV3 (WXT + React 19 + Tailwind v4 + Tesseract.js + KaTeX + Prism.js)
│   │   ├── entrypoints/   # background, content, offscreen, sidepanel
│   │   ├── lib/           # types, capture-gate, card-merger, ocr, storage, api client
│   │   └── scripts/       # copy-tesseract-assets.mjs, generate-icons.mjs, package-release.mjs
│   └── worker/      # Cloudflare Workers AI proxy (/api/health, /api/vision, /api/transcribe)
├── eval/            # Vitest test suite (50 tests) + 30-frame eval harness (scorecard.md)
└── .github/         # CI & automated GitHub Release workflow
```

## Local Development

Requires **Node.js 20+** and **npm**.

```bash
npm install
npm run build:extension   # builds apps/extension/.output/chrome-mv3
npm run build:worker      # dry-run bundles Cloudflare Worker
npm run typecheck         # checks extension, worker, and eval
npm test                  # runs Vitest unit & integration tests
npm run eval              # scores 30 labeled frames + dedup sequence
```

Start dev servers:

```bash
npm run dev:extension
npm run dev:worker        # http://127.0.0.1:8787
```

## Public Deployment & Release

### 1. Deploy the Cloudflare Worker

```bash
npm run deploy --workspace=@framenote/worker
# Optional: enable Sarvam AI for stronger Hinglish STT
cd apps/worker && npx wrangler secret put SARVAM_API_KEY
```

Note the deployed URL (e.g., `https://framenote-worker.<subdomain>.workers.dev`).

### 2. Build a Release Zip Pointed at Your Live Worker

```powershell
# PowerShell
$env:VITE_WORKER_URL="https://framenote-worker.<subdomain>.workers.dev"
npm run release:extension
```

```bash
# macOS / Linux
VITE_WORKER_URL="https://framenote-worker.<subdomain>.workers.dev" npm run release:extension
```

This creates `release/framenote-chrome-mv3-v0.1.0.zip` and its `.sha256` checksum.

### 3. Automated GitHub Release

1. In GitHub repo **Settings → Secrets and variables → Actions → Variables**, add `VITE_WORKER_URL` pointing to your deployed Worker URL.
2. Commit and push your release changes, then tag and push:

```bash
git tag v0.1.0
git push origin v0.1.0
```

GitHub Actions (`.github/workflows/ci-release.yml`) automatically runs typecheck, tests, eval, builds the extension, packages the `.zip` + `.sha256`, and publishes the GitHub Release.

## Verification & Eval Summary

| Check | Result |
| --- | --- |
| TypeScript (`extension`, `worker`, `eval`) | Exit 0 |
| Automated tests (Vitest) | **8/8 files, 50/50 passed** |
| 30-frame eval weighted accuracy | **98.8%** |
| Dark-mode detection accuracy | **100.0%** |
| Vision escalation P / R / F1 | **1.000 / 1.000 / 1.000** |
| Dedup stability sequence | **100.0% (10/10)** |

## License

[MIT](LICENSE)
