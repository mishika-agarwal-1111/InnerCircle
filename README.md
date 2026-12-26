# FrameNote

Visual-first Chrome Side Panel extension (with offline local MP4 mode) that turns English and Hinglish coding, DSA, and math lectures into synchronized, copyable study sheets.

## What It Does

Students watching long coding or math lectures constantly pause to take screenshots, copy code, or rewrite equations. FrameNote automates this inside Chrome's Side Panel by capturing only meaningful slide/code changes and pairing them with timestamped notes.

## Key Features

- **Smart Visual Capture:** Works on YouTube tabs and offline local MP4 files. Automatically skips cursor blinks and idle frames, capturing only real code edits or new slides.
- **In-Place Card Updates:** Updates the active code/math card as the instructor adds lines or steps instead of cluttering your notes with duplicates.
- **Tiered OCR & Vision AI:** Runs zero-cost local OCR (`Tesseract.js`) first, and automatically escalates tricky code or handwritten math to cloud Vision AI on Cloudflare Workers AI (Gemma 4 → Llama 4 Scout → Llama 3.2).
- **Hinglish Audio Sync:** Attach clipped audio or record segments from local MP4s for Hinglish/English transcription via Whisper Large v3 Turbo (with optional Sarvam AI support).
- **Study-Ready Export & Persistence:** Includes clickable `MM:SS` timestamp jumps, inline editing, durable local storage, adaptive light/dark theme, **Demo Mode**, and **Markdown (`.md`) / Anki (`.csv`)** export.

## Try It (No Setup Required)

1. Download the latest `framenote-chrome-mv3-v*.zip` from [GitHub Releases](https://github.com/mishika-agarwal-1111/InnerCircle/releases).
2. Unzip the file to a folder.
3. Open `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped folder.
5. Open the **FrameNote** Side Panel from the toolbar, then open any YouTube lecture or click **Load Demo Lecture**.

## Verification & Results

| Metric | Result |
| --- | --- |
| TypeScript check (`extension`, `worker`, `eval`) | Exit 0 |
| Automated tests (Vitest) | **8/8 files, 50/50 passed** |
| 30-frame eval weighted accuracy | **98.8%** |
| Dark-mode detection accuracy | **100.0%** |
| Vision escalation (P / R / F1) | **1.000 / 1.000 / 1.000** |
| Dedup stability sequence | **100.0% (10/10)** |

<details>
<summary><strong>Developer Setup & Self-Hosting</strong></summary>

Requires **Node.js 20+** and **npm**.

```bash
npm install
npm run build:extension   # builds apps/extension/.output/chrome-mv3
npm run build:worker      # dry-run bundles Cloudflare Worker
npm run typecheck         # checks extension, worker, and eval
npm test                  # runs Vitest tests
npm run eval              # runs 30-frame eval harness
```

Start dev servers:

```bash
npm run dev:extension
npm run dev:worker        # [http://127.0.0.1:8787](http://127.0.0.1:8787)
```

Deploy worker:

```bash
npm run deploy --workspace=@framenote/worker
```

*(Optional: run `npx wrangler secret put SARVAM_API_KEY` inside `apps/worker` for Sarvam AI Hinglish STT.)*

</details>

## License

[MIT](LICENSE)
