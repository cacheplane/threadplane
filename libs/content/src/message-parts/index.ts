// The parts tracker and the block locator: what turns an authorized Markdown
// answer into ordered Markdown slices and interactive blocks. They have their
// own entry point, and `@threadplane/content/messages` never imports it
// statically: that entry loads this code on first use (`loadMessageParts`),
// so an application whose messages are all plain Markdown never downloads it.
// A bundler keeps a lazily loaded module out of the initial JavaScript only
// when nothing an application loads up front imports it, re-exports included.
//
// The implementation takes its Markdown parser as an argument for the same
// reason, so the two functions are defined here, where the parser is imported.
import { createPartialMarkdownParser } from '@cacheplane/partial-markdown';
import type { MarkdownDocument } from '../markdown/types.js';
import {
  trackParts,
  type MessageParts,
} from '../messages/create-message-parts.js';
import {
  locateBlocks,
  type AnswerUiBlockPart,
} from '../messages/answer-ui.js';

export type {
  AnswerUiPart,
  MessagePart,
  MessageParts,
} from '../messages/create-message-parts.js';
export type { AnswerUiBlockPart } from '../messages/answer-ui.js';

/**
 * Creates the tracker for one message. Keep one per message ID for as long as
 * the row is in the transcript.
 *
 * An interactive part's key is `${index}:${epoch}`. The tracker keeps, for
 * each index, the longest source seen in the current epoch. A new source for
 * that index keeps the epoch when the longest source starts with it, which
 * covers a parser that withholds a line that may still close the fence and
 * identical text streamed again from a prefix under a new generation, or when
 * it extends the longest source of a block that has neither finished (been
 * `closed` or `complete`) nor failed (been `incomplete`). Anything else bumps
 * the epoch, and so does any change of source or phase after a failure. When
 * one index bumps, every later index in the same update bumps with it, except
 * a block that finished with exactly the source it still has: a server that
 * corrects one block of a message leaves its neighbours as they are. An
 * epoch is never reset. A Markdown slice's key is `md:${n}`, where `n` is the
 * number of interactive blocks before it.
 *
 * Two cases follow those rules and nothing else. A block that is `incomplete`
 * with reason `limit` has not failed, so it keeps one key while it streams.
 * A block that is absent from an update has no part, and when it returns its
 * source is compared with the longest source of its epoch like any other, so
 * identical text streamed again from an empty prefix keeps its key.
 *
 * A block is `incomplete` with reason `limit` when it is past the block limit
 * or the message is over the size limit, and `unclosed` when the message
 * completed without its closing fence. A block whose closing fence arrived is
 * `complete` however the message ended: a reply that was stopped, failed or
 * lost its connection loses only the block it was cut off in.
 *
 * While an authorized message streams, a last root child that is an empty
 * fenced code block is left out of the Markdown when its language is a prefix
 * of the interactive language, or when it has no language yet and the content
 * ends in the fence marks alone. The reader does not see a code block for a
 * fence that may be about to become an interactive block.
 *
 * @experimental
 */
export function createMessageParts(): MessageParts {
  return trackParts(createPartialMarkdownParser);
}

/**
 * Low-level locator: finds interactive blocks by child position in the root
 * of a partial Markdown document. A block is a root-level fenced code block
 * whose info string is exactly the `answerUiLimits()` language and
 * whose opening line starts at column 0 of the document's content. The parser
 * decides the first half and a scan of the raw lines confirms the second, so
 * a fence indented under a list item stays ordinary code. When the scan and
 * the parser count a different number of designated fences, as they do when
 * one sits inside an HTML block, nodes cannot be paired with lines and the
 * message has no interactive block at all. The caller owns
 * authorization, keys and epochs; prefer
 * {@link createMessageParts}.
 *
 * Examples inside a longer fence of backticks or tildes stay ordinary code,
 * even if delivery stops partway through. A line of at least as many matching
 * marks closes the outer fence so later blocks can run. If a delimiter in
 * HTML or display math makes that boundary ambiguous, later fences stay code.
 *
 * @experimental
 */
export function answerUiBlocks(
  document: MarkdownDocument,
  children: readonly {
    readonly type: string;
    readonly variant?: string;
    readonly language?: string | null;
    readonly meta?: string | null;
    readonly text?: string;
    readonly status: string;
  }[]
): ReadonlyMap<number, AnswerUiBlockPart> {
  return locateBlocks(createPartialMarkdownParser, document, children);
}
