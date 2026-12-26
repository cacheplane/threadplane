'use client';
import type { AgentError } from '@threadplane/core';
import { classNames } from './internal/class-names.js';

/** Displays an already classified error and explicit application-owned recovery intents. */
export interface ChatErrorProps {
  /** Borrowed display projection; nullish errors render nothing. */
  readonly error: AgentError | null | undefined;
  /** Retry request for a retryable error; `Chat` passes the app's `onRetry` or the session's `retry`. */
  readonly onRetry?: () => void;
  /** Application-owned status reconciliation request. */
  readonly onCheckStatus?: () => void;
  /** Retains the appropriate action while preventing activation. */
  readonly disabled?: boolean;
  /** Additional class names for the alert. */
  readonly className?: string;
}

/** @internal True for an error a new attempt can recover from. */
export const offersRetry = ({ retryable, recovery }: AgentError): boolean =>
  retryable && (recovery === 'retry' || recovery === undefined);

/** Passive, literal error notice with at most one supported recovery action. */
export function ChatError({
  error,
  onRetry,
  onCheckStatus,
  disabled,
  className,
}: ChatErrorProps) {
  if (error == null) return null;
  const action =
    error.recovery === 'check'
      ? onCheckStatus
      : offersRetry(error)
      ? onRetry
      : undefined;
  return (
    <div role="alert" className={classNames('tp-chat-error', className)}>
      <p className="tp-chat-error__message">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M12 8v4m0 4h.01" strokeLinecap="round" />
        </svg>
        {error.message}
      </p>
      {action && (
        <button type="button" disabled={disabled} onClick={() => action()}>
          {error.recovery === 'check' ? 'Check status' : 'Retry response'}
        </button>
      )}
      {error.detail && <p className="tp-chat-error__detail">{error.detail}</p>}
    </div>
  );
}
