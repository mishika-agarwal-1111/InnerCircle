import type {
  AudioNoteSegment,
  CodeSnippet,
  FrameContentCategory,
  StudyCard,
} from './types';

export interface CardMergeCandidate {
  frameHash: string;
  category: FrameContentCategory;
  title: string;
  markdown: string;
  codeBlocks: CodeSnippet[];
  latexBlocks: string[];
  rawOcrText: string;
  timestampSec: number;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'will',
  'are', 'was', 'were', 'have', 'has', 'had', 'not', 'but', 'can', 'then',
  'than', 'find', 'given', 'value', 'code', 'java', 'python', 'cpp', 'math',
  'algorithm', 'implementation', 'solution', 'step', 'problem', 'frame',
]);

function extractContentTokens(card: Pick<CardMergeCandidate, 'title' | 'markdown' | 'codeBlocks' | 'latexBlocks' | 'rawOcrText'>): Set<string> {
  const combined = [
    card.title,
    card.markdown,
    ...card.codeBlocks.map((b) => b.code),
    ...card.latexBlocks,
    card.rawOcrText,
  ]
    .join(' ')
    .toLowerCase();

  const matches = combined.match(/[a-z_][a-z0-9_]{1,}|\d+/g) ?? [];
  const tokens = new Set<string>();
  for (const raw of matches) {
    if (raw.length < 2) continue;
    if (STOP_WORDS.has(raw)) continue;
    tokens.add(raw);
  }
  return tokens;
}

function extractTitleTokens(title: string): Set<string> {
  const matches = title.toLowerCase().match(/[a-z0-9_]{2,}/g) ?? [];
  const tokens = new Set<string>();
  for (const t of matches) {
    if (!STOP_WORDS.has(t)) tokens.add(t);
  }
  return tokens;
}

function setOverlap(a: Set<string>, b: Set<string>): {
  intersection: number;
  containment: number;
  jaccard: number;
} {
  if (a.size === 0 || b.size === 0) {
    return { intersection: 0, containment: 0, jaccard: 0 };
  }
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const containment = intersection / a.size;
  const union = a.size + b.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;
  return { intersection, containment, jaccard };
}

function areCategoryFamiliesCompatible(
  prevCat: FrameContentCategory,
  nextCat: FrameContentCategory,
): boolean {
  if (prevCat === nextCat) return true;
  if (prevCat === 'mixed' && (nextCat === 'code' || nextCat === 'math')) return true;
  if (nextCat === 'mixed' && (prevCat === 'code' || prevCat === 'math')) return true;
  return false;
}

function getPrimaryCodeLanguage(codeBlocks: CodeSnippet[]): string | null {
  const lang = codeBlocks[0]?.language?.trim().toLowerCase();
  if (!lang || lang === 'text') return null;
  return lang;
}

function dedupeAudioNotes(
  prevNotes: AudioNoteSegment[],
  nextNotes: AudioNoteSegment[],
): AudioNoteSegment[] {
  const seen = new Set<string>();
  const merged: AudioNoteSegment[] = [];
  for (const note of [...prevNotes, ...nextNotes]) {
    const key = `${Math.round(note.startSec)}:${Math.round(note.endSec)}:${note.text.trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(note);
  }
  return merged;
}

/**
 * Returns the most recently captured card (tie-breaking by highest video timestamp).
 */
export function getLatestCard(cards: StudyCard[]): StudyCard | null {
  if (cards.length === 0) return null;
  return cards.reduce((latest, current) => {
    if (current.capturedAt > latest.capturedAt) return current;
    if (current.capturedAt === latest.capturedAt && current.timestampSec > latest.timestampSec) {
      return current;
    }
    return latest;
  });
}

/**
 * Determines whether a newly captured frame continues the previous card
 * (e.g. incremental live coding in the same method/file or adding steps to the
 * same math derivation) and should update that card in-place instead of creating a duplicate.
 */
export function shouldMergeIntoCard(
  prev: StudyCard,
  next: CardMergeCandidate,
  diffScore?: number,
): boolean {
  // Never overwrite cards manually edited by the user.
  if (prev.provenance === 'edited') {
    return false;
  }

  // Exact duplicate frame always merges in-place.
  if (prev.frameHash && prev.frameHash === next.frameHash) {
    return true;
  }

  const prevTokens = extractContentTokens(prev);
  const nextTokens = extractContentTokens(next);
  const tokenStats = setOverlap(prevTokens, nextTokens);

  const compatibleFamily = areCategoryFamiliesCompatible(prev.category, next.category);
  if (!compatibleFamily) {
    // Only merge across incompatible categories if the body text is strongly identical.
    return tokenStats.containment >= 0.5 && tokenStats.intersection >= 4;
  }

  const titleStats = setOverlap(
    extractTitleTokens(prev.title),
    extractTitleTokens(next.title),
  );

  // Previous code/derivation is still on screen with new lines/steps added.
  if (tokenStats.containment >= 0.38 && tokenStats.intersection >= 3) {
    return true;
  }

  if (tokenStats.jaccard >= 0.25 && tokenStats.intersection >= 3) {
    return true;
  }

  if (
    titleStats.jaccard >= 0.5 &&
    titleStats.intersection >= 2 &&
    (diffScore === undefined || diffScore < 0.45)
  ) {
    return true;
  }

  const prevLang = getPrimaryCodeLanguage(prev.codeBlocks);
  const nextLang = getPrimaryCodeLanguage(next.codeBlocks);
  if (
    prevLang &&
    nextLang &&
    prevLang === nextLang &&
    typeof diffScore === 'number' &&
    diffScore < 0.35
  ) {
    return true;
  }

  const bothMathFamily =
    (prev.category === 'math' || prev.category === 'mixed') &&
    (next.category === 'math' || next.category === 'mixed');
  if (bothMathFamily && typeof diffScore === 'number' && diffScore < 0.3) {
    return true;
  }

  return false;
}

/**
 * Merges a newer snapshot into an existing card while preserving its identity
 * and any attached Hinglish audio notes.
 */
export function mergeCardInPlace(prev: StudyCard, next: StudyCard): StudyCard {
  return {
    ...prev,
    timestampSec: next.timestampSec,
    capturedAt: next.capturedAt,
    frameHash: next.frameHash,
    imageKey: next.imageKey,
    thumbnailDataUrl: next.thumbnailDataUrl,
    provenance: next.provenance,
    category: next.category,
    ocrConfidence: next.ocrConfidence,
    needsVisionReview: next.needsVisionReview,
    visionStatus: next.visionStatus,
    visionError: next.visionError,
    title: next.title || prev.title,
    markdown: next.markdown || prev.markdown,
    codeBlocks: next.codeBlocks,
    latexBlocks: next.latexBlocks,
    audioNotes: dedupeAudioNotes(prev.audioNotes, next.audioNotes),
    rawOcrText: next.rawOcrText,
    darkModeInverted: next.darkModeInverted,
  };
}
