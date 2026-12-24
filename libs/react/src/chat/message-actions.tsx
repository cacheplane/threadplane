'use client';

import { ActionIcon } from '../internal/action-icon.js';
import { MessageActionButton } from './internal/message-action-button.js';
import { useState, type ReactNode } from 'react';
import { MessageRating, type MessageRatingValue } from './message-rating.js';
import { CopyIcon, useCopyFeedback } from '../internal/copy-feedback.js';

/** An explicitly authored action; IDs must be unique within the group. */
export interface MessageAction {
  readonly id: string;
  readonly label: string;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
  /** App-authored noninteractive decorative content; nullish and boolean values omit the icon. */
  readonly icon?: ReactNode;
  /** Visually hides the label with opt-in styles when true and an icon is supplied. */
  readonly iconOnly?: boolean;
}

/** Supplies message action buttons, an optional group-wide disabled state, and an accessible group label. */
export interface MessageActionsProps {
  readonly actions: readonly MessageAction[];
  readonly disabled?: boolean;
  readonly label?: string;
  readonly className?: string;
}

/** Borrowed action presentation. Commands, clipboard and feedback belong to the app. */
export function MessageActions({
  actions,
  disabled = false,
  label = 'Message actions',
  className,
}: MessageActionsProps) {
  if (!actions.length) return null;
  return (
    <div
      role="group"
      aria-label={label}
      className={['tp-message-actions', className].filter(Boolean).join(' ')}
    >
      {actions.map((action) => {
        const hasIcon = action.icon != null && typeof action.icon !== 'boolean';
        const iconOnly = action.iconOnly === true && hasIcon;
        return (
          <button
            key={action.id}
            type="button"
            className={[
              'tp-message-actions__action',
              iconOnly && 'tp-message-actions__action--icon-only',
            ]
              .filter(Boolean)
              .join(' ')}
            title={iconOnly ? action.label : undefined}
            disabled={disabled || action.disabled}
            onClick={() => {
              if (!disabled && !action.disabled) action.onSelect();
            }}
          >
            {hasIcon && (
              <span className="tp-message-actions__icon" aria-hidden="true">
                {action.icon}
              </span>
            )}
            <span className="tp-message-actions__label">{action.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** What `MessageList` and `Chat` accept as `messageActions`. */
export type BuiltInMessageActions =
  | boolean
  | {
      /**
       * Called with the copied text after the clipboard accepted it. That is
       * the message content, except for an answer whose Intelligent UI blocks
       * are rendered: there it is the prose without the blocks' source.
       */
      readonly onCopy?: (content: string, messageId: string) => void;
      /** Adds thumbs up and down; called with the new rating, or null when it is cleared. */
      readonly onRate?: (
        rating: MessageRatingValue | null,
        messageId: string
      ) => void;
      /**
       * Adds Regenerate; called with the message to answer again. `Chat` fills
       * this in from a session that has `regenerate`, so set it only to handle
       * the action yourself.
       */
      readonly onRegenerate?: (messageId: string) => void;
      /**
       * Adds Edit under each finished user message whose content is text alone;
       * Edit opens an inline editor, and Send calls this with the message and
       * the edited text. When it returns a promise, the message shows the
       * edited text until the promise settles, and a rejection (an edit the
       * session refused) opens the editor again with the text kept. `Chat`
       * fills this in from a session that has `edit`, so set it only to handle
       * the action yourself.
       */
      readonly onEdit?: (
        messageId: string,
        content: string
      ) => void | PromiseLike<unknown>;
    };

/**
 * Built-in Copy, and rating when asked, under one finished assistant message.
 * Copy is left out when there is no text to copy, and the group with it when
 * nothing else was asked for. Not part of the public entry.
 */
export function BuiltInActions({
  messageId,
  content,
  options,
  running = false,
}: {
  readonly messageId: string;
  readonly content: string;
  readonly options: Exclude<BuiltInMessageActions, false>;
  /** A run is active, so a new one cannot start. */
  readonly running?: boolean;
}) {
  const [rating, setRating] = useState<MessageRatingValue | null>(null);
  const onCopy = options === true ? undefined : options.onCopy;
  const onRate = options === true ? undefined : options.onRate;
  const onRegenerate = options === true ? undefined : options.onRegenerate;
  const { copied, copy } = useCopyFeedback(content, () =>
    onCopy?.(content, messageId)
  );
  const copyLabel = copied ? 'Copied' : 'Copy';
  // An answer that is only an interactive block has no prose.
  const copyable = content.trim().length > 0;
  if (!copyable && !onRegenerate && !onRate) return null;
  return (
    <div role="group" aria-label="Message actions" className="tp-message-actions tp-message-actions--built-in">
      {copyable && (
        <MessageActionButton
          data-copied={copied ? '' : undefined}
          title={copyLabel}
          onClick={(event) => copy(event.currentTarget.ownerDocument)}
        >
          <CopyIcon copied={copied} />
        </MessageActionButton>
      )}
      {onRegenerate && (
        <MessageActionButton
          title="Regenerate"
          disabled={running}
          onClick={() => {
            if (!running) onRegenerate(messageId);
          }}
        >
          <ActionIcon>
            <path d="M20 11a8 8 0 1 0-2.3 5.7" />
            <path d="M20 4v7h-7" />
          </ActionIcon>
        </MessageActionButton>
      )}
      {onRate && (
        <MessageRating
          messageId={messageId}
          value={rating}
          onValueChange={(next, id) => {
            setRating(next);
            onRate(next, id);
          }}
        />
      )}
    </div>
  );
}

/** Built-in Edit under one finished user message. Not part of the public entry. */
export function BuiltInUserActions({
  onEdit,
  disabled = false,
}: {
  readonly onEdit: () => void;
  /** A run is active or input is blocked, so an edit cannot be sent. */
  readonly disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Message actions"
      className="tp-message-actions tp-message-actions--built-in tp-message-actions--user"
    >
      <MessageActionButton
        aria-label="Edit message"
        title="Edit"
        disabled={disabled}
        onClick={() => {
          if (!disabled) onEdit();
        }}
      >
        <ActionIcon>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
        </ActionIcon>
      </MessageActionButton>
    </div>
  );
}
