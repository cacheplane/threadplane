'use client';
import { classNames } from './internal/class-names.js';

/** Presentation of a latest-activity action. The parent owns visibility. */
export type ScrollBubbleMode = 'streaming' | 'idle';

/** Passive action props; no session or scrolling owner is created. */
export interface ScrollBubbleProps {
  readonly mode: ScrollBubbleMode;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly label?: string;
  readonly className?: string;
}

/** Requests an explicit jump to the latest transcript activity. */
export function ScrollBubble({
  mode,
  onClick,
  disabled,
  label,
  className,
}: ScrollBubbleProps) {
  const text = label ?? 'Scroll to latest';
  return (
    <button
      type="button"
      disabled={disabled}
      title={text}
      className={classNames('tp-scroll-bubble', className)}
      aria-label={
        label ??
        (mode === 'streaming' ? 'Scroll to latest, response in progress' : text)
      }
      onClick={() => {
        if (!disabled) onClick();
      }}
    >
      {mode === 'streaming' ? (
        <span className="tp-scroll-bubble__dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      ) : (
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M12 5v14m7-7-7 7-7-7"
            strokeLinecap="round"
            strokeLinejoin="round"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      )}
      <span className={label === undefined ? 'tp-chat-sr-only' : undefined}>
        {text}
      </span>
    </button>
  );
}
