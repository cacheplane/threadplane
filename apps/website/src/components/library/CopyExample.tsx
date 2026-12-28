'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

export function CopyExample({ text, label }: { text: string; label: string }) {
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
