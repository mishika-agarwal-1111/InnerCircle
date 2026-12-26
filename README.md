# FrameNote

Visual-first Chrome Side Panel study sheet generator for Hinglish & English coding/math lectures.

FrameNote watches a lecture video (YouTube tab or local MP4), detects settled visual keyframes (slides, code editors, whiteboards, equations), runs **local-first OCR** with Tesseract.js inside the extension, and optionally escalates low-confidence frames to a Cloudflare Worker for structured vision markdown and Hinglish/English audio transcription.

## Architecture

```text
framenote/
├── apps/
│   ├── extension/   # Chrome MV3 extension (WXT + React 19 + Tailwind v4 + Tesseract.js + KaTeX + Prism)
│   │   ├── entrypoints/   # background, offscreen, content, sidepanel
│   │   ├── lib/           # shared types, OCR, preprocessing, dedup, storage, worker client
│   │   ├── public/icon/   # generated MV3 icons (16, 32, 48, 128)
│   │   └── scripts/       # copy-tesseract-assets.mjs, generate-icons.mjs
│   └── worker/      # Cloudflare Worker API (vision analysis, STT transcription, caching)
└── eval/            # Vitest unit tests & fixture evaluation harness
```

```text
YouTube / Local MP4
        │
        ▼
Content Script ──► Background Service Worker ──► Offscreen Canvas (crop, diff, settle, hash)
                                                        │
                                                        ▼ (locked keyframe)
                                                 Side Panel UI
                                            ┌───────────┴───────────┐
                                            ▼                       ▼
                                  Local Tesseract OCR      Cloudflare Worker API
                                  (offline, bundled wasm)  (optional Vision AI + STT)
```

## Quickstart

Requires **Node.js 20+** and **npm**.

```bash
# Install workspace dependencies (also copies Tesseract assets via postinstall)
npm install

# Build the Chrome MV3 extension
npm run build:extension

# Build (dry-run bundle) the Cloudflare Worker
npm run build:worker

# Typecheck all workspaces
npm run typecheck

# Run unit tests and evaluation harness
npm run test
npm run eval
```

### Development

```bash
# Start extension dev mode
npm run dev:extension

# Start Cloudflare Worker locally on http://127.0.0.1:8787
npm run dev:worker
```

## Demo Mode

FrameNote includes a built-in **Demo Mode** (`settings.demoMode = true` or toggle in the Side Panel settings). Demo Mode lets you test keyframe processing, vision enhancement, and Hinglish/English audio notes using bundled fixture responses without needing a live Cloudflare account or external API keys.

## Loading the Chrome MV3 Extension

1. Run `npm run build:extension`.
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked**.
5. Select the generated directory: `apps/extension/.output/chrome-mv3`.
6. Click the FrameNote toolbar icon to open the Side Panel.

## Cloudflare Worker Dev & Deploy

Run locally with Wrangler:

```bash
npm run dev --workspace=@framenote/worker
```

Deploy to Cloudflare:

```bash
npm run deploy --workspace=@framenote/worker
```

### Optional `SARVAM_API_KEY` Secret

By default, the worker uses Cloudflare Workers AI Whisper for speech-to-text. To enable Sarvam AI for improved Hinglish/Indic audio transcription, configure the optional `SARVAM_API_KEY` secret:

```bash
cd apps/worker
npx wrangler secret put SARVAM_API_KEY
```

For local `wrangler dev`, add `SARVAM_API_KEY=...` to `apps/worker/.dev.vars` (git-ignored).
