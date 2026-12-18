'use client';
import { useEffect, useRef, useState } from 'react';

/** The version on screen, how many there are, and where a choice goes. */
export interface MessageVersionsProps {
  /** The version on screen, 0-based, as in the session's `versions` entry. */
  readonly index: number;
  /** How many versions the turn has. */
  readonly count: number;
  /** Disables both buttons, as during a run. */
  readonly disabled?: boolean;
  /** Called with the 0-based index of the version the person asked for. */
  readonly onSelect: (index: number) => void;
  readonly className?: string;
}

/**
 * The version switcher under a user message: "Previous version", the text
 * "2 of 3", and "Next version". The buttons are disabled, not hidden, at the
 * ends and while `disabled`. A polite status announces "Showing version `{n}` of
 * `{N}`" each time the version on screen changes, and nothing on mount.
 *
 * Bind it to `snapshot.versions[message.id]` and wire `onSelect` to
 * `session.selectVersion(message.id, index)`.
 */
export function MessageVersions({
  index,
  count,
  disabled = false,
  onSelect,
  className,
}: MessageVersionsProps) {
  const [announcement, setAnnouncement] = useState('');
  const previous = useRef(index);
  useEffect(() => {
    if (previous.current !== index)
      setAnnouncement(`Showing version ${index + 1} of ${count}`);
    previous.current = index;
  }, [index, count]);
  return (
    <div
      role="group"
      aria-label="Message versions"
      className={['tp-message-versions', className].filter(Boolean).join(' ')}
    >
      <button
        type="button"
        className="tp-message-versions__button"
        aria-label="Previous version"
        title="Previous version"
        disabled={disabled || index <= 0}
        onClick={() => onSelect(index - 1)}
      >
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </button>
      <span className="tp-message-versions__label">
        {index + 1} of {count}
      </span>
      <button
        type="button"
        className="tp-message-versions__button"
        aria-label="Next version"
        title="Next version"
        disabled={disabled || index >= count - 1}
        onClick={() => onSelect(index + 1)}
      >
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M9 18l6-6-6-6" />
        </svg>
      </button>
      <span className="tp-chat-sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
