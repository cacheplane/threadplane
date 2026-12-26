'use client';
import type { AgentSnapshot } from '@threadplane/core';
import { classNames } from './internal/class-names.js';

/** Whether the running session is waiting for its first assistant text or content block. */
export function isTyping(
  snapshot: Pick<AgentSnapshot, 'status' | 'messages'>
): boolean {
  if (snapshot.status !== 'running') return false;
  const last = snapshot.messages.at(-1);
  return (
    !last ||
    last.role === 'user' ||
    (last.role === 'assistant' && last.content.length === 0 && !last.blocks?.length)
  );
}

/** Controlled waiting presentation; no session, execution or lifetime ownership. */
export interface TypingIndicatorProps {
  readonly active: boolean;
  readonly label?: string;
  readonly announce?: boolean;
  readonly className?: string;
}

/** Readable waiting label with decorative dots and optional polite announcement. */
export function TypingIndicator({
  active,
  label,
  announce = true,
  className,
}: TypingIndicatorProps) {
  if (!active) return null;
  return (
    <div
      className={classNames('tp-typing-indicator', className)}
      role={announce ? 'status' : undefined}
      aria-live={announce ? 'polite' : undefined}
      aria-atomic={announce ? true : undefined}
    >
      <span
        className={
          label === undefined
            ? 'tp-typing-indicator__label tp-chat-sr-only'
            : 'tp-typing-indicator__label'
        }
      >
        {label ?? 'Assistant is typing'}
      </span>
      <span className="tp-typing-indicator__dots">
        <span aria-hidden="true">·</span>
        <span aria-hidden="true">·</span>
        <span aria-hidden="true">·</span>
      </span>
    </div>
  );
}
