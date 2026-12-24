'use client';

import { useEffect, useRef, useState } from 'react';
import { writeClipboard } from '../markdown/clipboard.js';
import { ActionIcon } from './action-icon.js';

export function useCopyFeedback(text: string, onCopy?: () => void) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  function copy(document: Document) {
    writeClipboard(document, text).then(
      (written) => {
        if (!written || !mounted.current) return;
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 2000);
        onCopy?.();
      },
      () => undefined
    );
  }

  return { copied, copy };
}

export function CopyIcon({ copied }: { readonly copied: boolean }) {
  return (
    <ActionIcon>
      {copied ? (
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      ) : (
        <>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
        </>
      )}
    </ActionIcon>
  );
}
