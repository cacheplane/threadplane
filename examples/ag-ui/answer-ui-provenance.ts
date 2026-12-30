import type { Session } from '@threadplane/ag-ui';
import type { Message } from '@threadplane/core';

/** Only root assistant text streamed during an Answer UI run is executable.
 * Read the mode the app sent, never the live palette or a server state field.
 * The SDK checks the run ID and releases raw listeners on session disposal. */
export function answerUiProvenance(
  session: Pick<Session, 'onRawEvent'> & { getSnapshot(): { messages: readonly Message[] } },
  mode: () => string | undefined,
): (message: Message) => boolean {
  const replies = new Map<string, string>();
  let prior: Set<string> | undefined;
  let writing: string | undefined;
  session.onRawEvent?.(event => {
    if ('subagentRunId' in event && event.subagentRunId) return;
    switch (event.type) {
      case 'RUN_STARTED': {
        const ids = new Set(session.getSnapshot().messages.map(message => message.id));
        for (const id of replies.keys()) if (!ids.has(id)) replies.delete(id);
        prior = mode() === 'answer-ui' ? ids : undefined;
        writing = undefined;
        break;
      }
      case 'TEXT_MESSAGE_START':
        replies.delete(event.messageId);
        writing = prior && !prior.has(event.messageId) && event.role === 'assistant'
          ? event.messageId : undefined;
        break;
      case 'TEXT_MESSAGE_CONTENT':
        if (writing === event.messageId) {
          replies.set(writing, (replies.get(writing) ?? '') + event.delta);
        }
        break;
      case 'TEXT_MESSAGE_END':
        writing = undefined;
        break;
      case 'RUN_FINISHED':
      case 'RUN_ERROR':
        prior = undefined;
        writing = undefined;
        break;
    }
  });
  // A history snapshot alone cannot authorize code or replace an approved
  // program with a different one under the same message ID.
  return message => message.role === 'assistant' &&
    replies.get(message.id) === message.content &&
    session.getSnapshot().messages.includes(message);
}
