import React, { useMemo } from 'react';
import katex from 'katex';
import { CodeBlock } from './CodeBlock';

interface MathMarkdownProps {
  content: string;
  className?: string;
}

type BlockNode =
  | { type: 'code'; language: string; code: string }
  | { type: 'math-display'; expr: string }
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'paragraph'; text: string };

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLatex(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
    });
  } catch {
    return `<code class="fn-inline-code">${escapeHtml(expr)}</code>`;
  }
}

/**
 * Safely renders inline Markdown (inline code, inline $...$ LaTeX, **bold**, *italic*)
 * by extracting tokens into placeholders, escaping all raw text, then restoring rendered HTML.
 */
function renderInlineSafe(raw: string): string {
  const placeholders: string[] = [];
  const stash = (html: string): string => {
    const idx = placeholders.push(html) - 1;
    return `\u0000PH${idx}\u0000`;
  };

  // 1. Inline code spans first so `$` or `*` inside backticks are untouched
  let working = raw.replace(/`([^`\n]+)`/g, (_match, code: string) => {
    return stash(
      `<code class="rounded border border-[var(--fn-border)] bg-[var(--fn-surface-subtle)] px-1 py-0.5 font-mono text-[11px] text-[var(--fn-text)]">${escapeHtml(code)}</code>`,
    );
  });

  // 2. Inline LaTeX `\(...\)` (LLMs frequently emit these instead of `$...$`)
  working = working.replace(/\\\(([^)\n]+?)\\\)/g, (_match, expr: string) => {
    return stash(renderLatex(expr, false));
  });

  // 3. Inline LaTeX `$...$` (avoid currency like `$100` or `$ 50` and `$$`)
  working = working.replace(
    /(?<!\$)\$(?!\$)(?!\s)([^$\n]+?)(?<!\s)\$(?!\$)/g,
    (match, expr: string) => {
      // Skip pure currency / numeric strings like "$100" or "$4.99"
      if (/^[\d,.\s]+$/.test(expr)) {
        return match;
      }
      return stash(renderLatex(expr, false));
    },
  );

  // 4. Escape all remaining raw text to prevent XSS
  working = escapeHtml(working);

  // 5. Bold (**text**) and italic (*text*)
  working = working.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-[var(--fn-text)]">$1</strong>');
  working = working.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em class="italic text-[var(--fn-text-secondary)]">$1</em>');

  // 6. Restore placeholders
  working = working.replace(/\u0000PH(\d+)\u0000/g, (_m, idxStr: string) => {
    return placeholders[Number(idxStr)] ?? '';
  });

  return working;
}

function parseBlocks(markdown: string): BlockNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  const isSpecialStart = (line: string): boolean => {
    const trimmed = line.trim();
    return (
      trimmed.startsWith('```') ||
      trimmed.startsWith('$$') ||
      trimmed.startsWith('\\[') ||
      /^#{1,3}\s+/.test(trimmed) ||
      /^[-*]\s+/.test(trimmed)
    );
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([^\s`]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'text';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      blocks.push({ type: 'code', language: lang, code: codeLines.join('\n') });
      continue;
    }

    // Display LaTeX block (single-line or multi-line $$...$$ or \[...\])
    if (trimmed.startsWith('$$') || trimmed.startsWith('\\[')) {
      const closeDelim = trimmed.startsWith('$$') ? '$$' : '\\]';
      const afterOpen = trimmed.slice(2);
      const closingIdx = afterOpen.indexOf(closeDelim);
      if (closingIdx !== -1) {
        const expr = afterOpen.slice(0, closingIdx).trim();
        blocks.push({ type: 'math-display', expr });
        const remainder = afterOpen.slice(closingIdx + 2).trim();
        if (remainder) {
          blocks.push({ type: 'paragraph', text: remainder });
        }
        i++;
        continue;
      }

      const mathLines: string[] = [];
      if (afterOpen.trim()) {
        mathLines.push(afterOpen);
      }
      i++;
      while (i < lines.length) {
        const current = lines[i];
        const endPos = current.indexOf(closeDelim);
        if (endPos !== -1) {
          const before = current.slice(0, endPos).trim();
          if (before) mathLines.push(before);
          i++;
          break;
        }
        mathLines.push(current);
        i++;
      }
      blocks.push({ type: 'math-display', expr: mathLines.join('\n').trim() });
      continue;
    }

    // Heading (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, text: headingMatch[2].trim() });
      i++;
      continue;
    }

    // Bullet list (- or *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const itemMatch = /^\s*[-*]\s+(.+)$/.exec(lines[i]);
        if (!itemMatch) break;
        items.push(itemMatch[1].trim());
        i++;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    // Paragraph (join consecutive plain lines)
    const paraLines: string[] = [line.trimEnd()];
    i++;
    while (i < lines.length && lines[i].trim() && !isSpecialStart(lines[i])) {
      paraLines.push(lines[i].trimEnd());
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

export const MathMarkdown: React.FC<MathMarkdownProps> = ({
  content,
  className = '',
}) => {
  const blocks = useMemo(() => parseBlocks(content || ''), [content]);

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className={`fn-markdown min-w-0 space-y-2 text-[12.5px] leading-relaxed text-[var(--fn-text-secondary)] ${className}`}>
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'code':
            return (
              <CodeBlock
                key={`code-${index}`}
                language={block.language}
                code={block.code}
              />
            );
          case 'math-display':
            return (
              <div
                key={`math-${index}`}
                className="fn-math-display my-2 overflow-x-auto rounded-md border border-[var(--fn-border)] bg-[var(--fn-math-bg)] px-2.5 py-2 text-[var(--fn-text)]"
                dangerouslySetInnerHTML={{
                  __html: renderLatex(block.expr, true),
                }}
              />
            );
          case 'heading': {
            const cls =
              block.level === 1
                ? 'text-[14px] font-semibold text-[var(--fn-text)] pt-1'
                : block.level === 2
                  ? 'text-[13px] font-semibold text-[var(--fn-text)] pt-0.5'
                  : 'text-[11.5px] font-semibold uppercase tracking-wide text-[var(--fn-text-muted)]';
            const html = renderInlineSafe(block.text);
            if (block.level === 1) {
              return (
                <h1
                  key={`h-${index}`}
                  className={cls}
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              );
            }
            if (block.level === 2) {
              return (
                <h2
                  key={`h-${index}`}
                  className={cls}
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              );
            }
            return (
              <h3
                key={`h-${index}`}
                className={cls}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          case 'list':
            return (
              <ul
                key={`ul-${index}`}
                className="my-1 ml-4 list-disc space-y-1 text-[var(--fn-text-secondary)] marker:text-[var(--fn-text-muted)]"
              >
                {block.items.map((item, itemIdx) => (
                  <li
                    key={itemIdx}
                    className="break-words"
                    dangerouslySetInnerHTML={{ __html: renderInlineSafe(item) }}
                  />
                ))}
              </ul>
            );
          case 'paragraph':
            return (
              <p
                key={`p-${index}`}
                className="break-words whitespace-pre-wrap"
                dangerouslySetInnerHTML={{
                  __html: renderInlineSafe(block.text),
                }}
              />
            );
        }
      })}
    </div>
  );
};
