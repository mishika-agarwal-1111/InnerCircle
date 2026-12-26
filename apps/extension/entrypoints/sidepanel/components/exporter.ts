import type { StudyCard, StudySession } from '../../../lib/types';

/**
 * Format seconds into MM:SS (for < 1h) or H:MM:SS (for >= 1h).
 * Negative, NaN, or non-finite values return "00:00".
 */
export function formatTimestamp(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) {
    return '00:00';
  }
  const total = Math.floor(sec);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function provenanceLabel(provenance: StudyCard['provenance']): string {
  switch (provenance) {
    case 'local-ocr':
      return 'Local OCR';
    case 'vision-ai':
      return 'Vision AI';
    case 'edited':
      return 'Edited';
  }
}

function sourceLabel(source: StudySession['source']): string {
  switch (source) {
    case 'youtube-tab':
      return 'YouTube Tab';
    case 'local-mp4':
      return 'Local MP4';
    case 'demo-fixture':
      return 'Demo Fixture';
  }
}

function providerLabel(
  provider: StudyCard['audioNotes'][number]['provider'],
): string {
  switch (provider) {
    case 'cloudflare-whisper':
      return 'Whisper';
    case 'sarvam-ai':
      return 'Sarvam';
    case 'demo-fixture':
      return 'Demo';
  }
}

function normalizeForContainment(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function isSnippetEmbedded(markdown: string, snippet: string): boolean {
  const needle = normalizeForContainment(snippet);
  if (!needle) return true;
  const haystack = normalizeForContainment(markdown);
  return haystack.includes(needle);
}

function buildMissingCodeMarkdown(card: StudyCard): string {
  const extras = card.codeBlocks.filter(
    (block) => block.code.trim() && !isSnippetEmbedded(card.markdown, block.code),
  );
  if (extras.length === 0) return '';
  return extras
    .map((block) => {
      const lang = (block.language || 'text').trim();
      return `\`\`\`${lang}\n${block.code.trimEnd()}\n\`\`\``;
    })
    .join('\n\n');
}

function buildMissingLatexMarkdown(card: StudyCard): string {
  const extras = card.latexBlocks.filter(
    (expr) => expr.trim() && !isSnippetEmbedded(card.markdown, expr),
  );
  if (extras.length === 0) return '';
  return extras
    .map((expr) => {
      const trimmed = expr.trim();
      if (trimmed.startsWith('$$') && trimmed.endsWith('$$')) {
        return trimmed;
      }
      return `$$\n${trimmed}\n$$`;
    })
    .join('\n\n');
}

/**
 * Export a study session to a clean, structured Markdown study sheet.
 */
export function exportSessionToMarkdown(session: StudySession): string {
  const exportDate = new Date().toISOString().slice(0, 10);
  const sortedCards = [...session.cards].sort(
    (a, b) => a.timestampSec - b.timestampSec,
  );

  const lines: string[] = [
    `# ${session.title || 'FrameNote Study Sheet'}`,
    '',
    `- **Source:** ${sourceLabel(session.source)}${session.sourceUrl ? ` (${session.sourceUrl})` : ''}`,
    `- **Exported:** ${exportDate}`,
    `- **Cards:** ${sortedCards.length}`,
    '',
    '---',
    '',
  ];

  if (sortedCards.length === 0) {
    lines.push('_No captured study cards yet._', '');
    return lines.join('\n');
  }

  for (const card of sortedCards) {
    const ts = formatTimestamp(card.timestampSec);
    const conf = Math.round(
      Math.max(0, Math.min(100, Number.isFinite(card.ocrConfidence) ? card.ocrConfidence : 0)),
    );
    const reviewFlag = card.needsVisionReview ? ' · Needs Review' : '';

    lines.push(`## [${ts}] ${card.title || 'Untitled Frame'}`);
    lines.push('');
    lines.push(
      `> **Category:** \`${card.category}\` · **Provenance:** ${provenanceLabel(card.provenance)} · **Confidence:** ${conf}%${reviewFlag}`,
    );
    lines.push('');

    if (card.markdown.trim()) {
      lines.push(card.markdown.trim());
      lines.push('');
    }

    const extraCode = buildMissingCodeMarkdown(card);
    if (extraCode) {
      lines.push(extraCode);
      lines.push('');
    }

    const extraLatex = buildMissingLatexMarkdown(card);
    if (extraLatex) {
      lines.push(extraLatex);
      lines.push('');
    }

    if (card.audioNotes.length > 0) {
      lines.push('### Hinglish Audio Notes');
      lines.push('');
      for (const note of card.audioNotes) {
        const start = formatTimestamp(note.startSec);
        const end = formatTimestamp(note.endSec);
        const prov = providerLabel(note.provider);
        lines.push(`- **[${start}–${end}]** _(${prov})_ ${note.text.trim()}`);
      }
      lines.push('');
    }

    lines.push('---', '');
  }

  return lines.join('\n');
}

function escapeCsvField(value: string): string {
  const needsQuoting = /[",\r\n]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuoting ? `"${escaped}"` : escaped;
}

/**
 * Export a study session to RFC 4180 CSV suitable for Anki import.
 * Columns: Front,Back,Tags
 */
export function exportSessionToAnkiCsv(session: StudySession): string {
  const sortedCards = [...session.cards].sort(
    (a, b) => a.timestampSec - b.timestampSec,
  );
  const rows: string[] = ['Front,Back,Tags'];

  for (const card of sortedCards) {
    const ts = formatTimestamp(card.timestampSec);
    const front = `[${ts}] ${card.title || 'Untitled Frame'} (${card.category})`;

    const backParts: string[] = [];
    if (card.markdown.trim()) {
      backParts.push(card.markdown.trim());
    }
    const extraCode = buildMissingCodeMarkdown(card);
    if (extraCode) {
      backParts.push(extraCode);
    }
    const extraLatex = buildMissingLatexMarkdown(card);
    if (extraLatex) {
      backParts.push(extraLatex);
    }
    if (card.audioNotes.length > 0) {
      const notes = card.audioNotes
        .map(
          (note) =>
            `[${formatTimestamp(note.startSec)}-${formatTimestamp(note.endSec)}] (${providerLabel(note.provider)}) ${note.text.trim()}`,
        )
        .join('\n');
      backParts.push(`Audio Notes:\n${notes}`);
    }

    const back = backParts.join('\n\n') || card.rawOcrText.trim();
    const tags = ['framenote', card.category, card.provenance].join(' ');

    rows.push(
      [escapeCsvField(front), escapeCsvField(back), escapeCsvField(tags)].join(','),
    );
  }

  return rows.join('\r\n');
}

/**
 * Trigger a browser Blob download for generated text exports.
 */
export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') {
    throw new Error('downloadTextFile requires a browser environment');
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
