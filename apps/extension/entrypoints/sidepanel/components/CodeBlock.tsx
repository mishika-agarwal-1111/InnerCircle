import React, { useMemo, useState } from 'react';
import Prism from 'prismjs';
// CRITICAL: prism-c MUST be imported before prism-cpp, and prism-javascript before prism-typescript.
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-json';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
  language?: string;
  code: string;
}

const LANGUAGE_ALIASES: Record<string, string> = {
  py: 'python',
  python3: 'python',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  h: 'c',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
};

function resolveLanguage(input?: string): { id: string; label: string } {
  const raw = (input || 'text').trim().toLowerCase();
  const normalized = LANGUAGE_ALIASES[raw] ?? raw;
  if (normalized && Prism.languages[normalized]) {
    return { id: normalized, label: normalized };
  }
  return { id: 'plain', label: raw || 'text' };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const CodeBlock: React.FC<CodeBlockProps> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const { label, highlightedHtml } = useMemo(() => {
    const resolved = resolveLanguage(language);
    const cleaned = code.replace(/\n$/, '');
    const grammar = Prism.languages[resolved.id];
    const html = grammar
      ? Prism.highlight(cleaned, grammar, resolved.id)
      : escapeHtml(cleaned);
    return { label: resolved.label, highlightedHtml: html };
  }, [language, code]);

  const handleCopy = async () => {
    const textToCopy = code.replace(/\n$/, '');
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = textToCopy;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
      } finally {
        document.body.removeChild(textarea);
      }
    }
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fn-code-block my-2 overflow-hidden rounded-md border border-[var(--fn-border)] bg-[var(--fn-code-bg)]">
      <div className="flex items-center justify-between border-b border-[var(--fn-border)] bg-[var(--fn-code-header)] px-2.5 py-1">
        <span className="font-mono text-[10px] font-medium tracking-wide text-[var(--fn-text-muted)] uppercase">
          {label}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--fn-text-secondary)] transition-colors hover:bg-[var(--fn-surface-hover)] hover:text-[var(--fn-text)] cursor-pointer"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[var(--fn-ok-text)]" />
              <span className="text-[var(--fn-ok-text)]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto px-3 py-2.5">
        <pre className="m-0 bg-transparent p-0 font-mono text-[11.5px] leading-relaxed text-[var(--fn-code-text)]">
          <code
            className={`language-${label}`}
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
        </pre>
      </div>
    </div>
  );
};
