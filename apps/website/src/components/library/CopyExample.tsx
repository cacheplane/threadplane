'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { track } from '../../lib/analytics/client';
import { analyticsEvents } from '../../lib/analytics/events';

export function CopyExample({ text, label }: { text: string; label: 'prompt' | 'install command' }) {
  const [status, setStatus] = useState('');
  const [manual, showManual] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={status || 'Copy ' + label}
        title={status || 'Copy ' + label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            const prompt = label === 'prompt';
            track(prompt ? analyticsEvents.docsPromptCopied : analyticsEvents.marketingInstallCommandCopied, {
              surface: 'library_landing',
              cta_id: prompt ? 'copy_prompt' : 'copy_install',
            });
            setStatus('Copied');
            showManual(false);
          } catch {
            showManual(true);
          }
          setTimeout(() => setStatus(''), 2400);
        }}
      >
        <span aria-live="polite">
          {status || (label === 'prompt' ? 'Copy prompt' : '')}
        </span>
        {status === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
      </button>
      {manual && (
        <textarea
          className="ph-no-capture"
          aria-label={label}
          readOnly
          value={text}
          onFocus={(e) => e.target.select()}
          ref={(el) => {
            el?.select();
          }}
        />
      )}
    </>
  );
}
