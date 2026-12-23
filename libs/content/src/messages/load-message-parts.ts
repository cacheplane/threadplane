import { createPartialMarkdownParser } from '@cacheplane/partial-markdown';
import type { MessageParts } from './create-message-parts.js';

let loading: Promise<() => MessageParts> | undefined;

/**
 * Loads the parts tracker and resolves to a function that makes one, as
 * `createMessageParts` from `@threadplane/content/message-parts` does. The
 * tracker, the fence scanner and the block locator are needed only for a
 * message the application authorized, so an application whose messages are
 * all plain Markdown never downloads them: `createMessageContent` and
 * the chat libraries call this the first time such a message is shown.
 *
 * Loading changes no projector that already exists and none made later: what
 * a projector returns depends on its own options and history, never on what
 * the process has loaded, so a server and a browser project the same rows.
 * To have interactive parts from the first projection, hand the result to
 * the projector as its `parts` option. Every call returns the same promise.
 * A failed load rejects, and authorized messages then stay ordinary Markdown.
 *
 * @experimental
 */
export function loadMessageParts(): Promise<() => MessageParts> {
  return (loading ??= import('./create-message-parts.js').then(
    // The parser is handed in: the tracker's modules import nothing an
    // application loads up front, so loading them later costs it nothing now.
    (module) => () => module.trackParts(createPartialMarkdownParser)
  ));
}
