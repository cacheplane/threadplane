import type { Message } from '@threadplane/core';
import type { MarkdownSnapshot } from '../markdown/types.js';
import {
  locateBlocks,
  readGrowing,
  type InteractiveAnswerPart,
  type ParserFactory,
} from './interactive.js';
import { arrivingFence, interactiveEligible } from './interactive-policy.js';
import { prose } from './message-prose.js';

/**
 * One interactive block of a message, with the identity its owner is keyed by.
 *
 * @experimental
 */
export interface InteractivePart {
  readonly type: 'interactive';
  /** `${index}:${epoch}`. Stable for the life of this block's content. */
  readonly key: string;
  /** Ordinal among interactive blocks in the message. Blocks past the limit are numbered too. */
  readonly index: number;
  /**
   * The block's child index in the root of the Markdown document, the number
   * `interactiveAnswerBlocks` keys by.
   */
  readonly position: number;
  /** Bumps when the block's source is replaced rather than extended. Never reset. */
  readonly epoch: number;
  /** Untrusted input for the compiler. Never evaluated by the host. */
  readonly source: string;
  readonly phase: 'streaming' | 'closed' | 'complete' | 'incomplete';
  /** Present only when phase is 'incomplete'. */
  readonly reason?: 'unclosed' | 'limit' | 'delivery';
}

/**
 * One ordered piece of a message. A Markdown slice keeps the enclosing
 * document, so its definitions and citations still resolve. Keys are unique
 * within a message.
 *
 * @experimental
 */
export type MessagePart =
  | {
      readonly type: 'markdown';
      readonly key: string;
      /**
       * A reused slice keeps the document it was created with, so
       * `part.markdown.document.content` can lag the message while later
       * content streams.
       */
      readonly markdown: MarkdownSnapshot;
    }
  | {
      readonly type: 'json-render';
      readonly key: string;
      readonly source: string;
      readonly settled: boolean;
    }
  | { readonly type: 'a2ui'; readonly key: string; readonly source: string }
  | InteractivePart;

/**
 * Per-message tracker that splits a Markdown answer into ordered Markdown
 * slices and interactive blocks, and keeps block identity across updates.
 *
 * @experimental
 */
export interface MessageParts {
  /**
   * Returns the parts for the current Markdown of the message. `authorized`
   * is the application's decision for this message; without it, or for a
   * message that is not `interactiveEligible`, the result is one
   * Markdown part. A part whose fields did not change is the same object as
   * last time, and so is the array when no part changed.
   */
  update(
    markdown: MarkdownSnapshot,
    message: Message,
    authorized: boolean
  ): readonly MessagePart[];
  /**
   * The content with these interactive blocks removed, for Copy: each block
   * from its opening line through its closing line. Undefined when a block
   * cannot be found in the content, or when one would remain in the result.
   * `presentMessage` asks the tracker it was given; a tracker without this
   * method keeps the raw content as the Copy text.
   */
  prose?(
    content: string,
    parts: readonly InteractivePart[]
  ): string | undefined;
}

type MarkdownPart = Extract<MessagePart, { type: 'markdown' }>;
type Root = NonNullable<MarkdownSnapshot['root']>;
interface Block {
  /** Starts at 0 and is never reset for the life of the tracker. */
  epoch: number;
  /** The longest source seen in this epoch. */
  longest: string;
  /** A snapshot in this epoch was 'closed' or 'complete'. */
  finished: boolean;
  /** The longest source this epoch finished with; '' until it finishes. */
  closed: string;
  /** A snapshot in this epoch was 'incomplete' for a reason other than 'limit'. */
  failed: boolean;
  /** The last snapshot. */
  source: string;
  phase: InteractivePart['phase'];
  part?: InteractivePart;
}

/**
 * The tracker behind `createMessageParts`, which documents it.
 *
 * @internal
 */
export function trackParts(createParser: ParserFactory): MessageParts {
  const blocks: Block[] = [];
  const read = readGrowing();
  const slices = new Map<string, { from?: MarkdownSnapshot; part: MarkdownPart }>();
  let last: readonly MessagePart[] = Object.freeze([]);

  function slice(
    from: MarkdownSnapshot,
    ordinal: number,
    start: number,
    end: number
  ): MarkdownPart {
    const key = `md:${ordinal}`;
    const old = slices.get(key);
    const { root, document } = from;
    if (!root || (start === 0 && end === root.children.length)) {
      // The whole document is the snapshot itself.
      if (old?.from === from) return old.part;
      const part: MarkdownPart = Object.freeze({ type: 'markdown', key, markdown: from });
      slices.set(key, { from, part });
      return part;
    }
    const reusable = old && !old.from ? old.part : undefined;
    const before = reusable?.markdown;
    const prior = before?.root;
    // The parser's projection keeps unchanged nodes and definition maps, so
    // identity is the comparison.
    if (
      reusable &&
      before &&
      prior &&
      before.document.generation === document.generation &&
      before.document.phase === document.phase &&
      prior.children.length === end - start &&
      prior.children.every((child, index) => child === root.children[start + index]) &&
      (Object.keys(root) as (keyof Root)[]).every(
        (field) => field === 'children' || prior[field] === root[field]
      )
    )
      return reusable;
    const part: MarkdownPart = Object.freeze({
      type: 'markdown',
      key,
      markdown: Object.freeze({
        document,
        root: Object.freeze({
          ...root,
          children: Object.freeze(root.children.slice(start, end)),
        }),
      }),
    });
    slices.set(key, { part });
    return part;
  }

  function interactive(
    found: InteractiveAnswerPart,
    undelivered: boolean,
    forced: boolean
  ): { part: InteractivePart; bumped: boolean } {
    const { index, position, source } = found;
    const limited = found.reason === 'limit';
    const phase = undelivered && !limited ? 'incomplete' : found.phase;
    const reason = undelivered && !limited ? 'delivery' : found.reason;
    let block = blocks[index];
    let bumped = false;
    if (!block)
      block = blocks[index] = {
        epoch: 0,
        longest: source,
        finished: false,
        closed: '',
        failed: false,
        source,
        phase,
      };
    else if (
      forced ||
      (block.failed && (source !== block.source || phase !== block.phase)) ||
      !(
        block.longest.startsWith(source) ||
        (source.startsWith(block.longest) && !block.finished && !block.failed)
      ) ||
      // A finished epoch may be replayed from a prefix of what it finished
      // with. More than that is growth, even inside the longest source.
      (block.finished && source.length > block.closed.length)
    ) {
      bumped = true;
      block.epoch++;
      block.longest = source;
      block.closed = '';
      block.finished = block.failed = false;
    } else if (source.length > block.longest.length) block.longest = source;
    block.source = source;
    block.phase = phase;
    if (phase === 'closed' || phase === 'complete') {
      block.finished = true;
      if (source.length > block.closed.length) block.closed = source;
    }
    // Over the limit is not a failure: the block follows the prefix rules.
    if (phase === 'incomplete' && reason !== 'limit') block.failed = true;
    const old = block.part;
    if (
      old &&
      old.epoch === block.epoch &&
      old.position === position &&
      old.source === source &&
      old.phase === phase &&
      old.reason === reason
    )
      return { part: old, bumped };
    block.part = Object.freeze({
      type: 'interactive',
      key: `${index}:${block.epoch}`,
      index,
      position,
      epoch: block.epoch,
      source,
      phase,
      ...(reason && { reason }),
    });
    return { part: block.part, bumped };
  }

  const tracker: MessageParts = {
    update(markdown, message, authorized) {
      const { root, document } = markdown;
      const next: MessagePart[] = [];
      const found =
        authorized && root && interactiveEligible(message)
          ? locateBlocks(createParser, document, root.children, read)
          : undefined;
      let end = root?.children.length ?? 0;
      const tail = found && end ? root?.children[end - 1] : undefined;
      if (tail && arrivingFence(tail, document.content)) end--;
      if (!root || !found?.size) next.push(slice(markdown, 0, 0, end));
      else {
        const { delivery } = message;
        const undelivered =
          delivery.phase === 'complete' &&
          delivery.outcome !== 'success' &&
          delivery.outcome !== 'paused';
        let start = 0;
        let ordinal = 0;
        // Once one index bumps, the identity of every later one is in doubt.
        let forced = false;
        for (const [position, block] of found) {
          if (position > start)
            next.push(slice(markdown, ordinal, start, position));
          const { part, bumped } = interactive(block, undelivered, forced);
          forced ||= bumped;
          next.push(part);
          start = position + 1;
          ordinal++;
        }
        if (end > start) next.push(slice(markdown, ordinal, start, end));
      }
      if (
        next.length !== last.length ||
        next.some((part, index) => part !== last[index])
      )
        last = Object.freeze(next);
      return last;
    },
    // Copy text without the blocks needs the line scanner, which loads with
    // this module and not with the presentation.
    prose: (content, parts) => prose(createParser, content, parts),
  };
  return tracker;
}
