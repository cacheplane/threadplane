'use client';
import { useRef, useState } from 'react';
import { analyticsEvents } from '../../../lib/analytics/events';
import { track } from '../../../lib/analytics/client';
import { observeInstallCopy } from '../../../lib/growth/website-collector';

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="5" width="9" height="9" rx="1.5" />
      <path d="M11 5V3.5A1.5 1.5 0 009.5 2h-6A1.5 1.5 0 002 3.5v6A1.5 1.5 0 003.5 11H5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8.5l3.5 3.5L13 5" />
    </svg>
  );
}

const LANGUAGE_LABELS: Record<string, string> = {
  ts: 'TypeScript',
  typescript: 'TypeScript',
  tsx: 'TSX',
  js: 'JavaScript',
  javascript: 'JavaScript',
  jsx: 'JSX',
  json: 'JSON',
  python: 'Python',
  py: 'Python',
  bash: 'Shell',
  sh: 'Shell',
  shell: 'Shell',
  html: 'HTML',
  css: 'CSS',
  yaml: 'YAML',
  diff: 'Diff',
};

/** Blocks longer than this get a line-number gutter when `chrome` is on. */
const GUTTER_MIN_LINES = 4;

type PreProps = React.HTMLAttributes<HTMLPreElement> & {
  /** Blog posts: a bar with the language and the copy button, and line numbers. */
  chrome?: boolean;
  prompt?: boolean;
  'data-language'?: string;
  'data-line-count'?: string;
};

export function Pre({ children, className, chrome = false, prompt = false, ...props }: PreProps) {
  const ref = useRef<HTMLPreElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const copied = status === 'copied';

  const copy = async () => {
    const source = ref.current?.textContent ?? '';
    // The highlighter pads empty lines with a space. Keep prompt paragraphs intact.
    const text = prompt ? source.replace(/^ +$/gm, '') : source;
    // The page can change while the browser waits for clipboard permission.
    const surface = chrome ? 'blog' : ref.current?.closest('.api-reference-page') ? 'api' : 'docs';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      if (prompt && ref.current) {
        window.getSelection()?.selectAllChildren(ref.current);
        setStatus('manual');
      }
      return;
    }
    if (!prompt) observeInstallCopy(text);
    const properties = { surface, cta_id: 'copy_code' } as const;
    if (prompt) {
      track(analyticsEvents.docsPromptCopied, { surface, cta_id: 'copy_prompt' });
    } else if (surface === 'blog') {
      track(analyticsEvents.blogCodeCopied, properties);
    } else {
      track(analyticsEvents.docsCopyCodeClick, properties);
      track(analyticsEvents.docsCodeCopied, properties);
    }
    setStatus('copied');
    setTimeout(() => setStatus('idle'), 2000);
  };

  const copyButton = (
    <button
      onClick={copy}
      aria-label={copied ? 'Copied' : 'Copy code'}
      data-copied={copied ? '' : undefined}
      className="mdx-pre-copy"
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
  const pre = (
    <pre ref={ref} {...props} className={className ? `${className} mdx-pre` : 'mdx-pre'}>{children}</pre>
  );

  if (prompt) {
    return (
      <div className="chat-prompt">
        <button type="button" data-mdx-chrome onClick={copy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          <span aria-live="polite">{copied ? 'Copied' : 'Copy prompt'}</span>
        </button>
        {status === 'manual' && <span role="status">Copy the selected text manually.</span>}
        {pre}
      </div>
    );
  }

  if (chrome) {
    const language = LANGUAGE_LABELS[props['data-language'] ?? ''];
    const lines = Number(props['data-line-count'] ?? 0);
    const gutter = lines >= GUTTER_MIN_LINES
      ? Array.from({ length: lines }, (_, i) => String(i + 1)).join('\n')
      : null;
    return (
      <div className="mdx-pre-wrap" data-chrome="">
        <div className="mdx-pre-bar">
          {language ? <span className="mdx-pre-language">{language}</span> : <span />}
          {copyButton}
        </div>
        <div className="mdx-pre-body" data-gutter={gutter ? '' : undefined}>
          {gutter ? (
            <span className="mdx-pre-gutter" aria-hidden="true">
              {gutter}
            </span>
          ) : null}
          {pre}
        </div>
      </div>
    );
  }

  return (
    <div className="mdx-pre-wrap">
      {pre}
      {copyButton}
    </div>
  );
}
