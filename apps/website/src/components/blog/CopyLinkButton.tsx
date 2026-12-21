'use client';
import { useEffect, useRef, useState } from 'react';
import { analyticsEvents } from '../../lib/analytics/events';
import { track } from '../../lib/analytics/client';

function LinkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 9.5a3 3 0 004.2 0l2.3-2.3a3 3 0 00-4.2-4.2l-.8.8" />
      <path d="M9.5 6.5a3 3 0 00-4.2 0L3 8.8a3 3 0 004.2 4.2l.8-.8" />
    </svg>
  );
}

type CopyState = 'idle' | 'copied' | 'failed';

const BUTTON_TEXT: Record<CopyState, string> = {
  idle: 'Copy link',
  copied: 'Link copied',
  failed: 'Couldn’t copy',
};
const STATUS_TEXT: Record<CopyState, string> = {
  idle: '',
  copied: 'Link copied',
  failed: 'Couldn’t copy the link',
};

/** Copies the post's address, without the section the reader scrolled to. */
export function CopyLinkButton() {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (next: CopyState) => {
    setState(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };

  const copy = async () => {
    const url = `${window.location.origin}${window.location.pathname}`;
    try {
      // No clipboard (an insecure page) throws here too.
      await navigator.clipboard.writeText(url);
    } catch {
      show('failed');
      return;
    }
    track(analyticsEvents.blogCopyLinkClick, { surface: 'blog' });
    show('copied');
  };

  return (
    <>
      <button type="button" className="blog-copy-link" onClick={copy}>
        <LinkIcon />
        {BUTTON_TEXT[state]}
      </button>
      <span role="status" className="sr-only">
        {STATUS_TEXT[state]}
      </span>
    </>
  );
}
