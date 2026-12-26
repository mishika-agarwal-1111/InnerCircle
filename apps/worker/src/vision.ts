import { base64ToBytes } from './audio';
import type {
  CodeSnippet,
  FrameContentCategory,
  VisionRequest,
  VisionResponse,
} from './cache';

export const VISION_MODEL = '@cf/google/gemma-4-26b-a4b-it' as const;
export const VISION_FALLBACK_MODELS = [
  '@cf/meta/llama-4-scout-17b-16e-instruct',
  '@cf/meta/llama-3.2-11b-vision-instruct',
] as const;

const VALID_CATEGORIES = new Set<FrameContentCategory>([
  'code',
  'math',
  'slide',
  'diagram',
  'mixed',
]);

interface ParsedVisionPayload {
  title?: unknown;
  category?: unknown;
  markdown?: unknown;
  codeBlocks?: unknown;
  latexBlocks?: unknown;
  confidence?: unknown;
}

function stripDataUrl(input: string): string {
  const commaIdx = input.indexOf(',');
  if (input.startsWith('data:') && commaIdx !== -1) {
    return input.slice(commaIdx + 1).trim();
  }
  return input.trim();
}

function buildSystemPrompt(): string {
  return [
    'You are FrameNote, a strict VERBATIM visual OCR & transcription engine for CS, DSA, Math, and Physics lecture frames.',
    'Trust ONLY the pixels in the attached image. Never invent, guess, or substitute formulas, answers, or code from memory.',
    'Respond ONLY with a single valid JSON object (no markdown fences around the JSON, no commentary before or after).',
  ].join(' ');
}

function buildUserPrompt(): string {
  return [
    'Transcribe the lecture content visible in this image VERBATIM into this exact JSON schema:',
    '{',
    '  "title": "concise descriptive title (3-8 words)",',
    '  "category": "code" | "math" | "slide" | "diagram" | "mixed",',
    '  "markdown": "verbatim Markdown transcription using fenced ```lang blocks for code and $$...$$ / $...$ KaTeX LaTeX for math",',
    '  "codeBlocks": [{ "language": "java", "code": "..." }],',
    '  "latexBlocks": ["raw latex expression without $$ delimiters"],',
    '  "confidence": 0-100 integer',
    '}',
    'STRICT VERBATIM RULES:',
    '1. IGNORE non-content UI chrome: IDE menu bars (File Edit Source Refactor...), Package Explorer / file trees / sidebars, editor line numbers, console/status bars, OS title bars, instructor body/hands, YouTube watermarks/SUBSCRIBE badges, timestamps, and Next buttons.',
    '2. IF CODE / IDE FRAME: Transcribe EVERY visible line of source code from the active editor pane VERBATIM with exact spelling, types, operators, comments, and indentation inside BOTH a fenced ```<lang> block in "markdown" AND "codeBlocks". Identify the exact language (java, python, cpp, typescript, javascript, etc.). NEVER write a prose-only summary like "The provided code implements..." without transcribing the actual visible code lines!',
    '3. IF MATH / CHALKBOARD / IPAD FRAME: Scan top-to-bottom, column-by-column (left -> middle -> right). Transcribe the EXACT problem statement AND EVERY SINGLE handwritten equation/step shown on screen verbatim in valid KaTeX LaTeX ($$...$$ display, $...$ inline) for all symbols (e.g., \\\\vec{a}, \\\\hat{i}, \\\\hat{j}, \\\\hat{k}, \\\\frac{\\\\pi}{3}, \\\\theta, \\\\cos^2\\\\theta, \\\\sqrt{2}, \\\\pm, \\\\implies, \\\\lambda, \\\\cdot). End with the EXACT final answer written on the board — NEVER substitute an alternate derivation or different answer.',
    '4. JSON ESCAPING: Double-escape EVERY LaTeX backslash inside JSON strings (write "\\\\vec{a}", "\\\\frac{1}{2}", "\\\\theta", "\\\\right)", NOT "\\vec{a}", "\\frac{1}{2}", "\\theta", "\\right)").',
    '5. If no code is visible, set "codeBlocks": []. If no math is visible, set "latexBlocks": [].',
  ]
    .join('\n')
    .trim();
}

function extractTextFromAiResult(result: unknown): string {
  if (typeof result === 'string') return result;
  if (result && typeof result === 'object') {
    const record = result as Record<string, unknown>;
    // OpenAI ChatCompletionsOutput format (used by Gemma 4 & Llama 4 Scout)
    if (Array.isArray(record.choices) && record.choices.length > 0) {
      const firstChoice = record.choices[0] as Record<string, unknown> | undefined;
      const message = firstChoice?.message as Record<string, unknown> | undefined;
      const content = message?.content;
      if (typeof content === 'string') return content;
      if (Array.isArray(content)) {
        const joined = content
          .map((part) => {
            if (typeof part === 'string') return part;
            if (part && typeof part === 'object') {
              const p = part as Record<string, unknown>;
              if (typeof p.text === 'string') return p.text;
            }
            return '';
          })
          .join('');
        if (joined.trim()) return joined;
      }
    }
    // Legacy Workers AI format (Llama 3.2 11B Vision, etc.)
    if (typeof record.response === 'string') return record.response;
    if (typeof record.text === 'string') return record.text;
    if (typeof record.output === 'string') return record.output;
  }
  return '';
}

const LATEX_AMBIGUOUS_ESCAPE_RE =
  /^(?:frac|forall|fbox|frown|flat|beta|bar|begin|binom|big|Big|Bigg|bigg|bmod|bot|boxed|bowtie|bullet|theta|times|text|tau|tan|tilde|therefore|triangle|top|tfrac|to(?![a-zA-Z])|neq|ne(?![a-zA-Z])|nabla|nu(?![a-zA-Z])|not(?![a-zA-Z])|notin|ni(?![a-zA-Z])|nmid|right|rightarrow|Rightarrow|rho|rangle|rbrace|rbrack|rceil|rfloor|rm(?![a-zA-Z]))/;

/**
 * Repairs single-backslash LaTeX commands (e.g. \vec, \frac, \theta, \beta, \right)
 * and unescaped raw control characters inside JSON string literals.
 */
export function repairLatexJsonEscapes(rawJson: string): string {
  let out = '';
  let inString = false;

  for (let i = 0; i < rawJson.length; i++) {
    const ch = rawJson[i];

    if (!inString) {
      out += ch;
      if (ch === '"') {
        inString = true;
      }
      continue;
    }

    if (ch === '"') {
      out += ch;
      inString = false;
      continue;
    }

    if (ch === '\n') {
      out += '\\n';
      continue;
    }
    if (ch === '\r') {
      out += '\\r';
      continue;
    }
    if (ch === '\t') {
      out += '\\t';
      continue;
    }

    if (ch === '\\') {
      const next = rawJson[i + 1];
      if (next === undefined) {
        out += '\\\\';
        continue;
      }

      if (next === '\\' || next === '"' || next === '/') {
        out += '\\' + next;
        i += 1;
        continue;
      }

      if (next === 'u' && /^[0-9a-fA-F]{4}/.test(rawJson.slice(i + 2, i + 6))) {
        out += rawJson.slice(i, i + 6);
        i += 5;
        continue;
      }

      if (next === 'f' || next === 'b' || next === 't' || next === 'n' || next === 'r') {
        const rest = rawJson.slice(i + 1);
        if (LATEX_AMBIGUOUS_ESCAPE_RE.test(rest)) {
          out += '\\\\' + next;
          i += 1;
          continue;
        }
        out += '\\' + next;
        i += 1;
        continue;
      }

      // Any other single backslash escape (e.g. \vec, \hat, \lambda, \pi, \sqrt, \cos, \{)
      out += '\\\\' + next;
      i += 1;
      continue;
    }

    out += ch;
  }

  return out;
}

function tryParseJsonCandidate(candidate: string): ParsedVisionPayload | null {
  const trimmed = candidate.trim();
  if (!trimmed) return null;

  const attempts = [trimmed, repairLatexJsonEscapes(trimmed)];
  for (const text of attempts) {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as ParsedVisionPayload;
      }
    } catch {
      // Try next repair attempt.
    }
  }
  return null;
}

function unescapeLooseJsonString(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = value[i + 1];
    if (next === undefined) {
      out += '\\';
      continue;
    }
    if (next === '\\' || next === '"' || next === '/') {
      out += next;
      i += 1;
      continue;
    }
    if (next === 'n' || next === 'r' || next === 't') {
      const rest = value.slice(i + 1);
      if (LATEX_AMBIGUOUS_ESCAPE_RE.test(rest)) {
        out += '\\' + next;
      } else if (next === 'n') {
        out += '\n';
      } else if (next === 't') {
        out += '\t';
      }
      i += 1;
      continue;
    }
    out += '\\' + next;
    i += 1;
  }
  return out.trim();
}

/**
 * Tolerant regex field extraction used only when a response looks like JSON
 * (e.g. truncated output) so raw JSON scaffolding never leaks into card markdown.
 */
function extractPartialJsonFields(raw: string): ParsedVisionPayload | null {
  if (!/"(?:title|markdown|category|latexBlocks|codeBlocks)"\s*:/.test(raw)) {
    return null;
  }

  const titleMatch = raw.match(/"title"\s*:\s*"((?:\\.|[^"\\])*)"/);
  const categoryMatch = raw.match(/"category"\s*:\s*"((?:\\.|[^"\\])*)"/);
  const confidenceMatch = raw.match(/"confidence"\s*:\s*(\d{1,3})/);

  // Capture markdown even if truncated before its closing quote.
  const markdownMatch =
    raw.match(/"markdown"\s*:\s*"((?:\\.|[^"\\])*)"/) ??
    raw.match(/"markdown"\s*:\s*"([\s\S]*)$/);

  const latexBlocks: string[] = [];
  const latexArrayMatch = raw.match(/"latexBlocks"\s*:\s*\[([\s\S]*?)(?:\]|$)/);
  if (latexArrayMatch?.[1]) {
    for (const itemMatch of latexArrayMatch[1].matchAll(/"((?:\\.|[^"\\])*)"/g)) {
      const cleaned = unescapeLooseJsonString(itemMatch[1]);
      if (cleaned) latexBlocks.push(cleaned);
    }
  }

  const codeBlocks: CodeSnippet[] = [];
  const codeArrayMatch = raw.match(/"codeBlocks"\s*:\s*\[([\s\S]*?)(?:\]|$)/);
  if (codeArrayMatch?.[1]) {
    for (const objMatch of codeArrayMatch[1].matchAll(
      /"language"\s*:\s*"((?:\\.|[^"\\])*)"\s*,\s*"code"\s*:\s*"((?:\\.|[^"\\])*)"/g,
    )) {
      const language = unescapeLooseJsonString(objMatch[1]) || 'text';
      const code = unescapeLooseJsonString(objMatch[2]);
      if (code) codeBlocks.push({ language, code });
    }
  }

  if (!titleMatch && !markdownMatch && latexBlocks.length === 0 && codeBlocks.length === 0) {
    return null;
  }

  const title = titleMatch ? unescapeLooseJsonString(titleMatch[1]) : undefined;
  const category = categoryMatch ? unescapeLooseJsonString(categoryMatch[1]) : undefined;
  const markdown = markdownMatch
    ? unescapeLooseJsonString(markdownMatch[1].replace(/[",}\s]+$/, ''))
    : undefined;
  const confidence = confidenceMatch ? Number(confidenceMatch[1]) : undefined;

  return { title, category, markdown, codeBlocks, latexBlocks, confidence };
}

function extractJsonObject(raw: string): ParsedVisionPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Prefer fenced ```json ... ``` blocks.
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    const parsed = tryParseJsonCandidate(fenced[1]);
    if (parsed) return parsed;
  }

  // 2. Direct JSON parse (raw or LaTeX-escape repaired).
  const direct = tryParseJsonCandidate(trimmed);
  if (direct) return direct;

  // 3. First '{' to last '}' substring.
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const parsed = tryParseJsonCandidate(trimmed.slice(firstBrace, lastBrace + 1));
    if (parsed) return parsed;
  }

  // 4. Last-resort tolerant field extractor for truncated/malformed JSON.
  return extractPartialJsonFields(trimmed);
}

function extractCodeBlocksFromMarkdown(markdown: string): CodeSnippet[] {
  const blocks: CodeSnippet[] = [];
  const regex = /```([a-zA-Z0-9_+#.-]*)\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const language = (match[1] || 'text').toLowerCase();
    const code = match[2].replace(/\s+$/, '');
    if (code.trim().length > 0 && language !== 'json') {
      blocks.push({ language, code });
    }
  }
  return blocks;
}

function extractLatexBlocksFromMarkdown(markdown: string): string[] {
  const blocks: string[] = [];
  const displayRegex = /\$\$([\s\S]*?)\$\$/g;
  let match: RegExpExecArray | null;
  while ((match = displayRegex.exec(markdown)) !== null) {
    const expr = match[1].trim();
    if (expr) blocks.push(expr);
  }
  return blocks;
}

function normalizeCategory(value: unknown, codeBlocks: CodeSnippet[], latexBlocks: string[]): FrameContentCategory {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase() as FrameContentCategory;
    if (VALID_CATEGORIES.has(lower)) return lower;
  }
  if (codeBlocks.length > 0 && latexBlocks.length > 0) return 'mixed';
  if (codeBlocks.length > 0) return 'code';
  if (latexBlocks.length > 0) return 'math';
  return 'slide';
}

function normalizeCodeBlocks(value: unknown, markdown: string): CodeSnippet[] {
  if (Array.isArray(value)) {
    const cleaned = value
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const code = typeof rec.code === 'string' ? rec.code.replace(/\s+$/, '') : '';
        if (!code.trim()) return null;
        const language =
          typeof rec.language === 'string' && rec.language.trim()
            ? rec.language.trim().toLowerCase()
            : 'text';
        return { language, code };
      })
      .filter((x): x is CodeSnippet => x !== null);
    if (cleaned.length > 0) return cleaned;
  }
  return extractCodeBlocksFromMarkdown(markdown);
}

function normalizeLatexBlocks(value: unknown, markdown: string): string[] {
  if (Array.isArray(value)) {
    const cleaned = value
      .map((item) => (typeof item === 'string' ? item.trim().replace(/^\$+|\$+$/g, '') : ''))
      .filter((s) => s.length > 0);
    if (cleaned.length > 0) return cleaned;
  }
  return extractLatexBlocksFromMarkdown(markdown);
}

function inferTitle(markdown: string): string {
  const heading = markdown.match(/^#{1,3}\s+(.+)$/m);
  if (heading?.[1]) return heading[1].trim().slice(0, 80);
  const firstLine = markdown
    .split(/\r?\n/)
    .map((line) => line.replace(/[`*_#$>]/g, '').trim())
    .find((line) => line.length >= 4);
  return firstLine ? firstLine.slice(0, 72) : 'Analyzed Lecture Frame';
}

function buildModelCascade(preferredModel?: string): string[] {
  const candidates = [
    preferredModel?.trim(),
    VISION_MODEL,
    ...VISION_FALLBACK_MODELS,
  ].filter((m): m is string => Boolean(m));
  return Array.from(new Set(candidates));
}

function parseVisionModelText(
  text: string,
  frameHash: string,
  model: string,
): VisionResponse {
  const parsed = extractJsonObject(text);

  if (parsed) {
    let markdown =
      typeof parsed.markdown === 'string' && parsed.markdown.trim()
        ? parsed.markdown.trim()
        : text;
    const codeBlocks = normalizeCodeBlocks(parsed.codeBlocks, markdown);
    const latexBlocks = normalizeLatexBlocks(parsed.latexBlocks, markdown);
    const category = normalizeCategory(parsed.category, codeBlocks, latexBlocks);

    // Ensure code blocks are visibly rendered inside markdown if the model omitted fences.
    if (codeBlocks.length > 0 && !markdown.includes('```')) {
      const fenced = codeBlocks
        .map((b) => `\`\`\`${b.language || 'text'}\n${b.code}\n\`\`\``)
        .join('\n\n');
      markdown = `${markdown}\n\n${fenced}`.trim();
    }

    const rawConf = typeof parsed.confidence === 'number' ? parsed.confidence : Number(parsed.confidence);
    const confidence = Number.isFinite(rawConf)
      ? Math.max(0, Math.min(100, Math.round(rawConf)))
      : 86;
    const title =
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim().slice(0, 100)
        : inferTitle(markdown);

    return {
      frameHash,
      title,
      category,
      markdown,
      codeBlocks,
      latexBlocks,
      confidence,
      cached: false,
      model,
      source: 'cloudflare-ai',
    };
  }

  // Graceful plain-text fallback when the model skips JSON formatting.
  const fallbackMarkdown = text || 'No text detected in this frame.';
  const codeBlocks = extractCodeBlocksFromMarkdown(fallbackMarkdown);
  const latexBlocks = extractLatexBlocksFromMarkdown(fallbackMarkdown);
  const category = normalizeCategory(undefined, codeBlocks, latexBlocks);

  return {
    frameHash,
    title: inferTitle(fallbackMarkdown),
    category,
    markdown: fallbackMarkdown,
    codeBlocks,
    latexBlocks,
    confidence: 72,
    cached: false,
    model,
    source: 'cloudflare-ai',
  };
}

function isProseOnlyCodeSummary(res: VisionResponse): boolean {
  return (
    res.category === 'code' &&
    res.codeBlocks.length === 0 &&
    !res.markdown.includes('```')
  );
}

async function runSingleVisionModel(
  model: string,
  cleanedBase64: string,
  mimeType: string,
  ai: Ai,
): Promise<unknown> {
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt();

  if (model === '@cf/meta/llama-3.2-11b-vision-instruct') {
    const bytes = base64ToBytes(cleanedBase64);
    return ai.run(model, {
      prompt: `${systemPrompt}\n\n${userPrompt}`,
      image: Array.from(bytes),
      max_tokens: 1800,
      temperature: 0.1,
    });
  }

  const dataUrl = `data:${mimeType};base64,${cleanedBase64}`;
  const payload: Record<string, unknown> = {
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: userPrompt },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ],
    max_tokens: 2048,
    temperature: 0.1,
  };

  if (model === '@cf/google/gemma-4-26b-a4b-it') {
    payload.chat_template_kwargs = { enable_thinking: false };
  }

  return ai.run(model as keyof AiModels, payload as never);
}

/**
 * Analyzes a captured lecture frame using a multimodal Workers AI model cascade
 * (default: Gemma 4 26B A4B -> Llama 4 Scout 17B -> Llama 3.2 11B Vision).
 * Never injects garbled local OCR text into the prompt.
 */
export async function analyzeFrameVision(
  req: VisionRequest,
  env: { AI: Ai; VISION_MODEL?: string },
): Promise<VisionResponse> {
  const cleanedBase64 = stripDataUrl(req.imageBase64);
  if (!cleanedBase64) {
    throw new Error('imageBase64 is required for vision analysis.');
  }

  const mimeType = req.mimeType?.trim() || 'image/jpeg';
  const cascade = buildModelCascade(env.VISION_MODEL);
  let bestFallback: VisionResponse | null = null;
  let lastError: unknown = null;

  for (const model of cascade) {
    try {
      const rawResult = await runSingleVisionModel(model, cleanedBase64, mimeType, env.AI);
      const text = extractTextFromAiResult(rawResult).trim();
      if (!text) {
        continue;
      }

      const parsed = parseVisionModelText(text, req.frameHash, model);
      if (isProseOnlyCodeSummary(parsed)) {
        bestFallback = bestFallback ?? parsed;
        continue;
      }

      return parsed;
    } catch (err) {
      lastError = err;
    }
  }

  if (bestFallback) {
    return bestFallback;
  }

  if (lastError instanceof Error) {
    throw lastError;
  }
  throw new Error('All configured Vision AI models returned empty responses.');
}
