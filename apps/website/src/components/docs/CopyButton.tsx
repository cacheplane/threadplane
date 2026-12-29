'use client';
import { useState } from 'react';
import { analyticsEvents } from '../../lib/analytics/events';
import { track } from '../../lib/analytics/client';
import { observeInstallCopy } from '../../lib/growth/website-collector';

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="5" width="9" height="9" rx="1.5" />
      <path d="M11 5V3.5A1.5 1.5 0 009.5 2h-6A1.5 1.5 0 002 3.5v6A1.5 1.5 0 003.5 11H5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8.5l3.5 3.5L13 5" />
    </svg>
  );
}

interface Props {
  /** The exact string copied to the clipboard. */
  text: string;
  surface?: 'docs' | 'library_landing';
}

export function CopyButton({ text, surface = 'docs' }: Props) {
  const [copied, setCopied] = useState(false);

  const handleClick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      observeInstallCopy(text);
      const properties = { surface, cta_id: 'copy_install' } as const;
      track(analyticsEvents.docsCopyCodeClick, properties);
      track(analyticsEvents.marketingInstallCommandCopied, properties);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard access denied — silently ignore
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={copied ? 'Copied' : 'Copy install command'}
      className="docs-copy-button"
      data-copied={copied || undefined}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
}
