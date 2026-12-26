'use client';
import { ActionIcon } from '../internal/action-icon.js';
import type { ReactNode } from 'react';
import { ActivityChevron } from './activity-chevron.js';
import {
  ToolActivity,
  type ToolActivityInfo,
  type ToolSourcePlacement,
} from './tool-activity.js';
import { classNames } from './internal/class-names.js';

/** Explicit presentation state supplied by an application or adapter, never inferred from literal payloads. */
export type SubagentStatus =
  | 'pending'
  | 'running'
  | 'complete'
  | 'error'
  | 'unknown';

/** One message a child agent produced, with the tool activity that message requested. */
export interface SubagentMessageInfo {
  readonly id: string;
  /** Literal child text. Empty or absent text renders nothing. */
  readonly text?: string;
  /** Backend-supplied reasoning display text. */
  readonly reasoning?: string;
  readonly activities?: readonly ToolActivityInfo[];
}

/** Readonly evidence about one child agent. Does not own execution, sessions or persistence. */
export interface SubagentInfo {
  readonly id: string;
  /** The root tool call that started this child; `MessageList` renders the card in that call's place. */
  readonly toolCallId?: string;
  readonly name?: string;
  readonly description?: string;
  readonly status: SubagentStatus;
  readonly messages: readonly SubagentMessageInfo[];
  /** Safe user-facing copy for a failed child; diagnostic text stays with the app. */
  readonly errorSummary?: string;
}

const statusPaths = {
  pending: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  running: 'M21 12a9 9 0 1 1-9-9',
  complete: 'M4 12l5 5L20 6',
  error: 'M12 7v6m0 4h.01 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  unknown: 'M8 8a4 4 0 1 1 6 3.5Q12 13 12 14m0 4h.01',
};

const labels: Record<SubagentStatus, string> = {
  pending: 'Pending',
  running: 'Running',
  complete: 'Complete',
  error: 'Failed',
  unknown: 'Status unavailable',
};

/** Borrowed child evidence, an optional card class and an optional app-owned text renderer. */
export interface SubagentCardProps {
  readonly subagent: SubagentInfo;
  readonly className?: string;
  /** Replace literal child text, for example with app-owned Markdown. Keep stable. */
  readonly renderText?: (message: SubagentMessageInfo) => ReactNode;
  /**
   * Where sources declared by the child's calls appear. Defaults to links under each call. `panel`
   * shows none here, for a message whose Sources panel lists them; `MessageList` and `Chat` do this.
   */
  readonly sources?: ToolSourcePlacement;
}

/** A child agent's name, status and message count, with its messages and tool activity behind one disclosure. */
export function SubagentCard({
  subagent,
  className,
  renderText,
  sources,
}: SubagentCardProps) {
  const task = subagent.description?.trim();
  const rawName = subagent.name?.trim();
  const name = rawName && rawName !== 'tools' ? rawName : undefined;
  const count = subagent.messages.length;
  return (
    <section
      className={classNames('tp-subagent-card', className)}
      data-status={subagent.status}
      data-subagent-id={subagent.id}
    >
      <details className="tp-subagent-card__details">
        <summary>
          <svg
            aria-hidden="true"
            className="tp-subagent-card__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <path d="M6 8v8m0-3c0-5 12 0 12-5M9 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0" />
          </svg>
          <span className="tp-subagent-card__heading">
            <span
              className={
                task
                  ? 'tp-subagent-card__description'
                  : 'tp-subagent-card__name'
              }
            >
              {task || name || 'Subagent'}
            </span>
            <span className="tp-subagent-card__count">
              {task && name && task !== name && (
                <>
                  <span className="tp-subagent-card__name">{name}</span> ·{' '}
                </>
              )}
              {count} {count === 1 ? 'message' : 'messages'}
            </span>
          </span>
          <span className="tp-subagent-card__status">
            <ActionIcon>
              <path d={statusPaths[subagent.status]} />
            </ActionIcon>
            {labels[subagent.status]}
          </span>
          <ActivityChevron />
        </summary>
        <div className="tp-subagent-card__body">
          {count === 0 && (
            <p className="tp-subagent-card__empty">No messages yet.</p>
          )}
          {subagent.messages.map((message) => (
            <div
              key={message.id}
              className="tp-subagent-card__message"
              data-message-id={message.id}
            >
              {message.reasoning && (
                <p className="tp-subagent-card__reasoning">
                  {message.reasoning}
                </p>
              )}
              {renderText
                ? renderText(message)
                : message.text && (
                    <p className="tp-subagent-card__text">{message.text}</p>
                  )}
              {message.activities?.map((activity) => (
                <ToolActivity
                  key={activity.id}
                  activity={activity}
                  sources={sources}
                />
              ))}
            </div>
          ))}
        </div>
      </details>
      {subagent.status === 'error' && (
        <p className="tp-subagent-card__error" role="alert">
          {subagent.errorSummary ??
            'This subagent could not finish. Open it to see what it did.'}
        </p>
      )}
    </section>
  );
}
