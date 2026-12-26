import type { CodeSnippet, FrameContentCategory } from '../types';

export interface OcrWord {
  text: string;
  confidence: number;
}

export interface OcrClassification {
  averageConfidence: number;
  category: FrameContentCategory;
  needsVisionReview: boolean;
  suggestedTitle: string;
  formattedMarkdown: string;
  codeBlocks: CodeSnippet[];
  latexBlocks: string[];
  rawText: string;
}

const CODE_KEYWORD_RE =
  /\b(def|function|const|let|var|class|return|public|private|protected|static|void|int|float|double|string|boolean|export|import|from|async|await|elif|endif|struct|typedef|namespace|template|using|try|catch|except|finally|for|while|if|else|switch|case|new)\b/g;

const STRONG_CODE_TOKEN_RE =
  /(#include|std::|\bcout\b|\bcin\b|\bprint\s*\(|console\.log|public\s+static|(?<!=)=>|===|!==|!=|\+\+|(?<![-+])--(?!>|-)|&&|\|\||::|self\.|nullptr|\bdef\s+[A-Za-z_]\w*\s*\(|\bfunction\s+[A-Za-z_]\w*\s*\(|\b(const|let|var)\s+[A-Za-z_]\w*\s*=|\bclass\s+[A-Z]\w*)/g;

const MATH_SYMBOL_RE = /[∑∫∏√∞±×÷≈≠≤≥∈∉⊂⊆∪∩∀∃∂∇θΘλαβγδεπσΣΔΩμϕφ→⇒⇔∝≡]/g;

const LATEX_CMD_RE =
  /\\(frac|sum|int|prod|sqrt|lim|log|ln|sin|cos|tan|alpha|beta|gamma|delta|theta|lambda|pi|sigma|Delta|Sigma|Theta|Omega|infty|leq|geq|neq|approx|cdot|times|to|Rightarrow|Leftrightarrow|left|right|text|mathbb|mathcal|partial|nabla|forall|exists|in)\b/g;

const RECURRENCE_OR_BIG_O_RE = /\b([OΘΩ]\s*\([^)\n]{1,32}\)|T\s*\(\s*n[^)\n]{0,24}\)|dp\s*\[[^\]\n]{1,32}\])/g;

const DIAGRAM_ARROW_RE = /(-->|<->|<--|==>|\+---+|\|---+|[┌┐└┘│─├─└─▼▲►◄◇○●])/g;

const DIAGRAM_KEYWORD_RE =
  /\b(node|edge|queue|stack|root|left|right|layer|client|server|api|db|database|bfs|dfs|cache|worker|gateway|broker|service|vertex|vertices|graph|tree|heap|bucket|request|response)\b/gi;

const BULLET_LINE_RE = /^\s*(?:[-*•▪◦‣–]|\d+[.)])\s+/;

const GARBLED_CHAR_RE = /[\uFFFD□■]/g;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function normalizeText(rawText: string): string {
  return rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\u00A0/g, ' ');
}

function countMatches(text: string, re: RegExp): number {
  const clone = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  const matches = text.match(clone);
  return matches ? matches.length : 0;
}

function computeAverageConfidence(rawText: string, words: OcrWord[]): number {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    return 0;
  }

  let weightedSum = 0;
  let totalWeight = 0;

  for (const word of words) {
    const token = word.text.trim();
    if (token.length === 0 || !Number.isFinite(word.confidence)) {
      continue;
    }
    const weight = Math.max(1, token.length);
    weightedSum += clamp(word.confidence, 0, 100) * weight;
    totalWeight += weight;
  }

  if (totalWeight === 0) {
    return 0;
  }

  let score = weightedSum / totalWeight;

  const garbledCount = countMatches(trimmed, GARBLED_CHAR_RE);
  if (garbledCount > 0) {
    const garbledRatio = garbledCount / Math.max(1, trimmed.length);
    if (garbledRatio > 0.02) {
      const penalty = Math.min(25, garbledRatio * 150);
      score -= penalty;
    }
  }

  return Math.round(clamp(score, 0, 100) * 10) / 10;
}

function isCodeLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return false;
  }

  if (
    STRONG_CODE_TOKEN_RE.test(trimmed) ||
    /^(import|from|export|def|class|function|const|let|var|return|if|elif|else|for|while|switch|case|try|catch|except|finally|public|private|protected|static|async|struct|interface|type)\b/.test(
      trimmed,
    ) ||
    /^(#|\/\/|\/\*|\*\/)/.test(trimmed)
  ) {
    STRONG_CODE_TOKEN_RE.lastIndex = 0;
    return true;
  }
  STRONG_CODE_TOKEN_RE.lastIndex = 0;

  if (/[{};]\s*$/.test(trimmed) && !/^\s*[-*•]/.test(trimmed)) {
    return true;
  }

  if (/\)\s*:\s*$/.test(trimmed) || /\)\s*\{\s*$/.test(trimmed)) {
    return true;
  }

  if (/^\s{2,}\S/.test(line) && /[=()[\]{}.;:]/.test(trimmed)) {
    return true;
  }

  if (/^[A-Za-z_]\w*(?:\s*\.\s*[A-Za-z_]\w*)*\s*\([^)]*\)\s*;?$/.test(trimmed)) {
    return true;
  }

  if (/^[A-Za-z_]\w*\s*(?:\[[^\]]+\])?\s*=\s*[^=]/.test(trimmed) && !MATH_SYMBOL_RE.test(trimmed)) {
    MATH_SYMBOL_RE.lastIndex = 0;
    return true;
  }
  MATH_SYMBOL_RE.lastIndex = 0;

  return false;
}

function isMathLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return false;
  }

  if (
    /^\s*(const|let|var|function|def|class|import|export|if|for|while|return)\b/.test(trimmed) &&
    !LATEX_CMD_RE.test(trimmed)
  ) {
    LATEX_CMD_RE.lastIndex = 0;
    return false;
  }
  LATEX_CMD_RE.lastIndex = 0;

  const symbols = countMatches(trimmed, MATH_SYMBOL_RE);
  const latexCmds = countMatches(trimmed, LATEX_CMD_RE);
  const recurrence = countMatches(trimmed, RECURRENCE_OR_BIG_O_RE);

  if (latexCmds >= 1 || symbols >= 1 || recurrence >= 1) {
    return true;
  }

  if (/^\s*\$\$[\s\S]+\$\$\s*$/.test(trimmed) || /^\s*\\\[[\s\S]+\\\]\s*$/.test(trimmed)) {
    return true;
  }

  // Equation-like standalone expression (e.g. f(x) = x^2 + 2x + 1 or a/b = c/d)
  if (
    /^[A-Za-z][A-Za-z0-9_'\s()[\],]*=\s*[^=;]+$/.test(trimmed) &&
    /[\^_*/+\-()]/.test(trimmed) &&
    trimmed.length <= 120 &&
    !/[;{}]/.test(trimmed)
  ) {
    return true;
  }

  return false;
}

function isBulletLine(line: string): boolean {
  return BULLET_LINE_RE.test(line);
}

function isProseSentenceLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0 || isCodeLine(line)) {
    return false;
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.length >= 5 && (/[.?!:]$/.test(trimmed) || isBulletLine(line));
}

const IDE_CHROME_LINE_RE =
  /^(?:\s*eclipse-workspace\b|\s*File\s+Edi?t\s+(?:View|Source|Refactor|Navigate|Search|Project|Run|Window|Help)\b|\s*\d*\s*Package\s+E[a-z]{0,4}lo|\s*(?:Writable|Smart Insert)\b|\s*<terminated>|\s*Seas\s*\|\s*<terminated>|\s*SUBSCRIBE\s*$|\s*DO IT!*\s*$)/i;

const SIDEBAR_NOISE_LINE_RE =
  /^\s*(?:[>»#]+\s+\S+.*|\S+\s+\d{1,3}\s+(?:private|public|protected|for|if|while|int|return|System\.|mergeSort|void)\b|(?:\d{1,3}%?\s+)?[A-Za-z_]\w*\s+\d{1,3}\s+(?:private|public|for|if|while|int|return|System\.))/;

function cleanIdeChromeLines(lines: string[]): { cleanedLines: string[]; chromeRemovedCount: number } {
  const cleanedLines: string[] = [];
  let chromeRemovedCount = 0;

  for (const line of lines) {
    if (IDE_CHROME_LINE_RE.test(line)) {
      chromeRemovedCount += 1;
      continue;
    }
    cleanedLines.push(line);
  }

  return { cleanedLines, chromeRemovedCount };
}

function detectIdeLayoutNoise(
  rawLines: string[],
  cleanedLines: string[],
  chromeRemovedCount: number,
  category: FrameContentCategory,
): boolean {
  if (category !== 'code' && category !== 'mixed') {
    return false;
  }

  const nonEmptyRaw = rawLines.filter((l) => l.trim().length > 0);
  if (chromeRemovedCount >= 2 && nonEmptyRaw.length >= 6) {
    return true;
  }

  let sidebarInterleaveCount = 0;
  for (const line of cleanedLines) {
    if (SIDEBAR_NOISE_LINE_RE.test(line)) {
      sidebarInterleaveCount += 1;
    }
  }

  return sidebarInterleaveCount >= 3 || (chromeRemovedCount >= 1 && sidebarInterleaveCount >= 2);
}

function inferCodeLanguage(code: string): string {
  const trimmed = code.trim();
  if (/(#include\s*<|std::|\bcout\s*<<|\bcin\s*>>|\bnullptr\b|\bint\s+main\s*\(|\bvector\s*<)/.test(trimmed)) {
    return 'cpp';
  }
  if (
    /(\bSystem\.out\.print(?:ln)?\b|\b(public|private|protected)\s+static\s+(?:void|int|long|double|boolean|String)\b|\b(?:int|long|double|char|boolean|String)\s*\[\s*\]|\bimport\s+java\.|\bArrayList<|\bHashMap<|\bimplements\s+\w+|\b@Override\b)/.test(
      trimmed,
    )
  ) {
    return 'java';
  }
  if (
    /(\bdef\s+\w+\s*\(|\belif\b|(?<!\.)\bprint\s*\(|\bself\.|\brange\s*\(|\bNone\b|\bTrue\b|\bFalse\b|\bfrom\s+\w+\s+import\b)/.test(
      trimmed,
    )
  ) {
    return 'python';
  }
  if (
    /(\binterface\s+[A-Z]\w*|\btype\s+[A-Z]\w*\s*=|\bexport\s+(interface|type)\b|:\s*(string|number|boolean|unknown|any)\b|\bPromise<|\bRecord<|\bas\s+const\b)/.test(
      trimmed,
    )
  ) {
    return 'typescript';
  }
  if (
    /(\b(const|let|var)\s+\w+\s*=|\bfunction\s+\w*\s*\(|=>|\bconsole\.log\b|===|!==|\bmodule\.exports\b)/.test(trimmed)
  ) {
    return 'javascript';
  }
  if (
    /\b(SELECT|FROM|WHERE|JOIN|GROUP\s+BY|ORDER\s+BY|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE)\b/i.test(
      trimmed,
    ) &&
    countMatches(trimmed, /\b(SELECT|FROM|WHERE|JOIN|GROUP\s+BY|ORDER\s+BY|INSERT|UPDATE|DELETE|CREATE|TABLE)\b/gi) >=
      2
  ) {
    return 'sql';
  }
  if (/^(#!\/bin\/(ba)?sh|\$\s+\w+|npm\s+|git\s+|docker\s+|curl\s+|sudo\s+)/m.test(trimmed)) {
    return 'bash';
  }
  return 'text';
}

function stripOuterCodeFences(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  return match ? match[1] : trimmed;
}

function unwrapLatexDelimiter(expr: string): string {
  let cleaned = expr.trim();
  if (cleaned.startsWith('$$') && cleaned.endsWith('$$') && cleaned.length >= 4) {
    cleaned = cleaned.slice(2, -2).trim();
  } else if (cleaned.startsWith('\\[') && cleaned.endsWith('\\]') && cleaned.length >= 4) {
    cleaned = cleaned.slice(2, -2).trim();
  } else if (cleaned.startsWith('\\(') && cleaned.endsWith('\\)') && cleaned.length >= 4) {
    cleaned = cleaned.slice(2, -2).trim();
  } else if (cleaned.startsWith('$') && cleaned.endsWith('$') && cleaned.length >= 2) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function normalizeBullet(line: string): string {
  return line.replace(/^\s*[•▪◦‣–]\s+/, '- ').replace(/^\s*\*\s+/, '- ');
}

function classifyCategory(lines: string[], trimmedText: string): FrameContentCategory {
  if (trimmedText.length === 0) {
    return 'slide';
  }

  const nonEmptyLines = lines.filter((line) => line.trim().length > 0);
  const wordTokens = trimmedText.split(/\s+/).filter(Boolean);
  const totalWords = wordTokens.length;

  const strongCodeTokens = countMatches(trimmedText, STRONG_CODE_TOKEN_RE);
  const codeKeywords = countMatches(trimmedText, CODE_KEYWORD_RE);
  const braceSemiCount = countMatches(trimmedText, /[{};]|(?<!=)=>|\(\);/g);
  const codeLineCount = nonEmptyLines.filter(isCodeLine).length;
  const indentedLines = nonEmptyLines.filter((line) => /^(?:\t| {2,})\S/.test(line)).length;
  const codeScore =
    strongCodeTokens * 2.5 +
    Math.min(codeKeywords, 6) * 0.8 +
    Math.min(braceSemiCount, 8) * 0.7 +
    codeLineCount * 1.1 +
    (indentedLines >= 2 ? 1.5 : 0);

  const mathSymbols = countMatches(trimmedText, MATH_SYMBOL_RE);
  const latexCmds = countMatches(trimmedText, LATEX_CMD_RE);
  const recurrenceMatches = countMatches(trimmedText, RECURRENCE_OR_BIG_O_RE);
  const mathLineCount = nonEmptyLines.filter(isMathLine).length;
  const hasEquation = /\b[A-Za-z][A-Za-z0-9_()[\]]*\s*=\s*[^=;]+/.test(trimmedText) && !strongCodeTokens;
  const mathScore =
    mathSymbols * 2.2 +
    latexCmds * 2.5 +
    recurrenceMatches * 2.0 +
    mathLineCount * 1.2 +
    (hasEquation ? 1.0 : 0);

  const diagramArrows =
    countMatches(trimmedText, DIAGRAM_ARROW_RE) +
    (strongCodeTokens === 0 ? countMatches(trimmedText, /->/g) : 0);
  const diagramKeywords = countMatches(trimmedText, DIAGRAM_KEYWORD_RE);
  const avgWordsPerLine = nonEmptyLines.length > 0 ? totalWords / nonEmptyLines.length : 0;
  const shortLabelLines = nonEmptyLines.filter((line) => {
    const wc = line.trim().split(/\s+/).filter(Boolean).length;
    return wc > 0 && wc <= 3 && !/[.?!]$/.test(line.trim());
  }).length;
  const shortLabelRatio = nonEmptyLines.length > 0 ? shortLabelLines / nonEmptyLines.length : 0;
  const diagramScore =
    diagramArrows * 2.5 +
    Math.min(diagramKeywords, 5) * 0.9 +
    (shortLabelRatio >= 0.7 && nonEmptyLines.length >= 2 && avgWordsPerLine <= 3 ? 2.5 : 0) +
    (totalWords <= 14 && diagramKeywords >= 1 && !isProseSentenceLine(trimmedText) ? 1.5 : 0);

  const bulletLines = nonEmptyLines.filter(isBulletLine).length;
  const proseLines = nonEmptyLines.filter(isProseSentenceLine).length;
  const nonCodeWords = nonEmptyLines
    .filter((line) => !isCodeLine(line))
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
  const slideScore =
    bulletLines * 1.6 +
    proseLines * 1.8 +
    (totalWords >= 15 && avgWordsPerLine >= 4.5 ? 2.0 : 0);

  const strongCode = codeScore >= 4.5 || (strongCodeTokens >= 1 && codeLineCount >= 2);
  const strongMath = mathScore >= 3.5 || (mathSymbols + latexCmds + recurrenceMatches >= 2);
  const strongProse = (proseLines >= 2 || bulletLines >= 2) && nonCodeWords >= 12;

  if (strongCode && (strongMath || strongProse)) {
    return 'mixed';
  }

  if (strongCode && codeScore >= mathScore) {
    return 'code';
  }

  if (strongMath && mathScore >= diagramScore && mathScore >= slideScore * 0.85) {
    return 'math';
  }

  if (
    diagramScore >= 3.5 &&
    diagramScore >= slideScore &&
    diagramScore >= codeScore &&
    proseLines === 0 &&
    bulletLines <= 1
  ) {
    return 'diagram';
  }

  if (mathScore >= 2.2 && mathScore > codeScore && mathScore > slideScore) {
    return 'math';
  }

  if (trimmedText.length < 25 && diagramArrows + diagramKeywords >= 1 && codeScore < 3 && mathScore < 2) {
    return 'diagram';
  }

  return 'slide';
}

function extractCodeBlocks(lines: string[], category: FrameContentCategory): CodeSnippet[] {
  if (category === 'code') {
    const code = stripOuterCodeFences(lines.join('\n')).trim();
    if (!code) {
      return [];
    }
    return [{ language: inferCodeLanguage(code), code }];
  }

  if (category !== 'mixed') {
    return [];
  }

  const blocks: CodeSnippet[] = [];
  let buffer: string[] = [];

  const flush = () => {
    while (buffer.length > 0 && buffer[0].trim() === '') {
      buffer.shift();
    }
    while (buffer.length > 0 && buffer[buffer.length - 1].trim() === '') {
      buffer.pop();
    }
    const nonEmptyCount = buffer.filter((line) => line.trim().length > 0).length;
    if (nonEmptyCount > 0) {
      const code = stripOuterCodeFences(buffer.join('\n')).trim();
      if (code.length > 0) {
        blocks.push({ language: inferCodeLanguage(code), code });
      }
    }
    buffer = [];
  };

  for (const line of lines) {
    if (isCodeLine(line)) {
      buffer.push(line);
    } else if (line.trim() === '' && buffer.length > 0) {
      buffer.push(line);
    } else {
      flush();
    }
  }
  flush();

  return blocks;
}

function extractLatexBlocks(lines: string[], trimmedText: string, category: FrameContentCategory): string[] {
  const seen = new Set<string>();
  const blocks: string[] = [];

  const pushUnique = (expr: string) => {
    const cleaned = unwrapLatexDelimiter(expr);
    if (cleaned.length < 2 || seen.has(cleaned)) {
      return;
    }
    seen.add(cleaned);
    blocks.push(cleaned);
  };

  // Explicit $$...$$ or \[...\] blocks anywhere in text
  for (const match of trimmedText.matchAll(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g)) {
    pushUnique(match[1] ?? match[2] ?? '');
  }

  if (category === 'math' || category === 'mixed' || category === 'slide') {
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || isCodeLine(line)) {
        continue;
      }
      if (isMathLine(line)) {
        pushUnique(trimmed);
      }
    }
  }

  return blocks;
}

function buildFormattedMarkdown(
  lines: string[],
  category: FrameContentCategory,
  codeBlocks: CodeSnippet[],
): string {
  const trimmedFull = lines.join('\n').trim();
  if (!trimmedFull) {
    return '';
  }

  if (category === 'code') {
    const snippet = codeBlocks[0];
    if (!snippet) {
      return `\`\`\`text\n${trimmedFull}\n\`\`\``;
    }
    return `\`\`\`${snippet.language}\n${snippet.code}\n\`\`\``;
  }

  if (category === 'math') {
    const out: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        out.push('');
        continue;
      }
      if (isMathLine(line)) {
        out.push(`$$${unwrapLatexDelimiter(trimmed)}$$`);
      } else {
        out.push(normalizeBullet(trimmed));
      }
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  if (category === 'mixed') {
    const out: string[] = [];
    let codeBuffer: string[] = [];

    const flushCode = () => {
      while (codeBuffer.length > 0 && codeBuffer[codeBuffer.length - 1].trim() === '') {
        codeBuffer.pop();
      }
      if (codeBuffer.length > 0) {
        const code = stripOuterCodeFences(codeBuffer.join('\n')).trim();
        if (code) {
          out.push(`\`\`\`${inferCodeLanguage(code)}\n${code}\n\`\`\``);
        }
      }
      codeBuffer = [];
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (isCodeLine(line)) {
        codeBuffer.push(line);
      } else if (trimmed === '' && codeBuffer.length > 0) {
        codeBuffer.push(line);
      } else {
        flushCode();
        if (!trimmed) {
          out.push('');
        } else if (isMathLine(line)) {
          out.push(`$$${unwrapLatexDelimiter(trimmed)}$$`);
        } else {
          out.push(normalizeBullet(trimmed));
        }
      }
    }
    flushCode();
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  if (category === 'diagram') {
    const hasAsciiArt = countMatches(trimmedFull, /[+\-|┌┐└┘│─├─└─▼▲►◄]/g) >= 3;
    if (hasAsciiArt) {
      return `\`\`\`text\n${trimmedFull}\n\`\`\``;
    }
    return lines
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => `- ${line}`)
      .join('\n');
  }

  // 'slide'
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return '';
      }
      return normalizeBullet(trimmed);
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildSuggestedTitle(lines: string[], category: FrameContentCategory): string {
  const MAX_LEN = 72;
  const candidate = lines
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !/^```/.test(line) && !/^[-*_=+]{3,}$/.test(line));

  if (!candidate) {
    return 'Untitled Frame';
  }

  let title = candidate
    .replace(/^#{1,6}\s+/, '')
    .replace(/^\s*(?:[-*•▪◦‣–]|\d+[.)])\s+/, '')
    .replace(/^\$\$|\$\$$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) {
    title = category === 'code' ? 'Code Snippet' : category === 'math' ? 'Math Formula' : 'Untitled Frame';
  }

  if (title.length > MAX_LEN) {
    return `${title.slice(0, MAX_LEN - 3).trimEnd()}...`;
  }

  return title;
}

/**
 * Pure heuristic OCR confidence scorer, content classifier, and Markdown structurer.
 */
export function scoreAndStructureOcr(
  rawText: string,
  words: OcrWord[],
  confidenceThreshold = 65,
): OcrClassification {
  const normalized = normalizeText(rawText);
  const rawLines = normalized.split('\n');
  const { cleanedLines, chromeRemovedCount } = cleanIdeChromeLines(rawLines);
  const lines = cleanedLines.length > 0 ? cleanedLines : rawLines;
  const trimmedText = lines.join('\n').trim();

  let averageConfidence = computeAverageConfidence(normalized.trim(), words);
  const category = classifyCategory(lines, trimmedText);
  const hasIdeNoise = detectIdeLayoutNoise(rawLines, cleanedLines, chromeRemovedCount, category);

  if (hasIdeNoise) {
    averageConfidence = Math.min(averageConfidence, Math.max(0, confidenceThreshold - 10));
  }

  const needsVisionReview =
    hasIdeNoise ||
    averageConfidence < confidenceThreshold ||
    category === 'diagram' ||
    (category === 'math' && averageConfidence < 80) ||
    trimmedText.length < 8;

  const codeBlocks = extractCodeBlocks(lines, category);
  const latexBlocks = extractLatexBlocks(lines, trimmedText, category);
  const formattedMarkdown = buildFormattedMarkdown(lines, category, codeBlocks);
  const suggestedTitle = buildSuggestedTitle(lines, category);

  return {
    averageConfidence,
    category,
    needsVisionReview,
    suggestedTitle,
    formattedMarkdown,
    codeBlocks,
    latexBlocks,
    rawText: trimmedText,
  };
}
