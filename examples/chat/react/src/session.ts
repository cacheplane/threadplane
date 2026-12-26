import { type } from '@threadplane/core';
import { createSession } from '@threadplane/langgraph';
import { a2uiRendererCapabilities } from '@threadplane/react/a2ui';
import type { DemoSession, DemoState } from './shell';

/**
 * The canonical graph has side-effect model nodes such as `generate_title`;
 * only the `generate` node's tokens belong in the transcript.
 */
const TRANSCRIPT_NODE_NAMES = ['generate'] as const;

/**
 * One session of the canonical graph, the graph the Angular example talks to.
 *
 * - `rawMessages` publishes each message's wire extras as `Message.extra`,
 *   which is where a reloaded answer, or its question, carries the graph's
 *   Answer UI mark.
 * - `autoLoad` reads a restored thread's history when the session is
 *   created. That is a read: no run starts until the person sends a message.
 */
export function createDemoSession(context: {
  readonly apiUrl: string;
  readonly threadId: string | null;
  readonly onThreadId: (threadId: string) => void;
}): DemoSession {
  return createSession({
    apiUrl: context.apiUrl,
    assistantId: 'chat',
    threadId: context.threadId,
    onThreadId: context.onThreadId,
    a2uiRendererCapabilities: a2uiRendererCapabilities(),
    transcriptNodeNames: TRANSCRIPT_NODE_NAMES,
    rawMessages: true,
    autoLoad: true,
    stateType: type<DemoState>(),
  });
}
