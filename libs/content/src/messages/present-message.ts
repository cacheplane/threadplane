import type { Message } from '@threadplane/core';
import type { MarkdownSnapshot } from '../markdown/types.js';
import { classifyMessageContent } from './classify-message-content.js';
import type {
  InteractivePart,
  MessagePart,
  MessageParts,
} from './create-message-parts.js';
import { interactiveEligible } from './interactive-policy.js';

/**
 * How one message is shown: its format, whether one surface owns it, its
 * ordered parts and what Copy copies.
 *
 * A presentation describes the content, not the host. A framework treats a
 * format as a surface only when the matching renderer is configured;
 * otherwise it renders `row.markdown` with the normal message actions.
 *
 * @experimental
 */
export interface MessagePresentation {
  /** What the whole message is. */
  readonly format: 'pending' | 'markdown' | 'json-render' | 'a2ui';
  /** 'message': one surface owns the message. 'inline': ordered Markdown and blocks. */
  readonly placement: 'message' | 'inline';
  /** Ordered. Never empty except while pending. */
  readonly parts: readonly MessagePart[];
  /**
   * True when a surface, not prose, is what the reader sees. For JSON Render
   * it is true while streaming and, when complete, only for a settled spec.
   * A framework may raise it itself for a complete candidate that its own
   * partial parser resolves to a renderable spec.
   */
  readonly surface: boolean;
  /** What Copy copies. */
  readonly copyText: string;
}

const EMPTY: readonly MessagePart[] = Object.freeze([]);

/**
 * Decides how a message is presented. A JSON Render or A2UI message is one
 * part with `placement: 'message'`; anything else is Markdown, inline.
 * Messages the assistant did not write are always Markdown.
 *
 * Passing `parts` authorizes interactive blocks for this message: pass the
 * message's tracker only when the application selected the message by trusted
 * provenance. Without it, designated fences stay ordinary code.
 *
 * A JSON Render candidate is a surface while it streams. When complete it is
 * a surface only if it is settled; see {@link MessagePresentation.surface}.
 *
 * `copyText` is the raw content, except for a complete answer with
 * interactive blocks, where it is the prose with each block removed. If any
 * block cannot be found in the content, or one would remain, the raw content
 * is kept. A message whose designated fences the scan and the parser count
 * differently has no interactive block, so its Copy text is the raw content.
 * Removing blocks is the tracker's `prose`; a {@link MessageParts} without
 * that method keeps the raw content.
 *
 * @experimental
 */
export function presentMessage(
  message: Message,
  markdown: MarkdownSnapshot,
  parts?: MessageParts
): MessagePresentation {
  const { content } = message;
  const assistant = message.role === 'assistant';
  const found = assistant
    ? classifyMessageContent(content, message.delivery.phase)
    : ({ kind: 'markdown' } as const);
  if (found.kind === 'pending')
    return Object.freeze({
      format: 'pending',
      placement: 'inline',
      parts: EMPTY,
      surface: false,
      copyText: content,
    });
  if (found.kind === 'json-render' || found.kind === 'a2ui')
    return Object.freeze({
      format: found.kind,
      placement: 'message',
      parts: Object.freeze([
        Object.freeze(
          found.kind === 'a2ui'
            ? { type: 'a2ui', key: 'a2ui', source: found.source }
            : {
                type: 'json-render',
                key: 'json-render',
                source: content,
                settled: found.settled,
              }
        ),
      ]),
      surface:
        found.kind === 'a2ui' ||
        message.delivery.phase === 'streaming' ||
        found.settled,
      copyText: content,
    });
  const list: readonly MessagePart[] = parts
    ? parts.update(markdown, message, interactiveEligible(message))
    : Object.freeze([
        Object.freeze({ type: 'markdown', key: 'md:0', markdown }),
      ]);
  const blocks = list.filter(
    (part): part is InteractivePart => part.type === 'interactive'
  );
  return Object.freeze({
    format: 'markdown',
    placement: 'inline',
    parts: list,
    surface: false,
    copyText:
      blocks.length && message.delivery.phase === 'complete'
        ? parts?.prose?.(content, blocks) ?? content
        : content,
  });
}
