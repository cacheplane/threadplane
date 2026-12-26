import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Message } from '@threadplane/core';
import { createMarkdown } from '@threadplane/content/markdown';
import {
  createMessageParts,
  type AnswerUiPart,
} from '@threadplane/content/message-parts';

/** One turn of the parity fixture shared by content, React and Angular. */
export interface RecordedTurn {
  readonly name: string;
  readonly role: Message['role'];
  readonly content: string;
  readonly phase: 'streaming' | 'complete';
  readonly outcome?: 'success' | 'error' | 'aborted' | 'paused';
  readonly authorized: boolean;
  readonly toolCallIds?: string[];
  readonly expect: {
    readonly parts: string[];
    readonly phases?: string[];
    readonly reasons?: string[];
  };
}
export const recordedTurns: RecordedTurn[] = JSON.parse(
  readFileSync(
    resolve(
      import.meta.dirname,
      '../../../../fixtures/generative-ui/turns.json'
    ),
    'utf8'
  )
).turns;

/** The message of a recorded turn and the interactive blocks its row carries. */
export function recordedBlocks(turn: RecordedTurn) {
  const delivery =
    turn.phase === 'complete'
      ? {
          phase: 'complete' as const,
          generation: 'run',
          outcome: turn.outcome ?? 'success',
        }
      : { phase: 'streaming' as const, generation: 'run' };
  const message = {
    id: 'm1',
    role: turn.role,
    content: turn.content,
    ...(turn.toolCallIds && { toolCallIds: turn.toolCallIds }),
    delivery,
  } as Message;
  const markdown = createMarkdown({
    generation: 'run',
    phase: turn.phase,
    content: turn.content,
  });
  const parts = createMessageParts().update(
    markdown.getSnapshot(),
    message,
    turn.authorized
  );
  markdown.dispose();
  return {
    message,
    blocks: parts.filter(
      (part): part is AnswerUiPart => part.type === 'answer-ui'
    ),
  };
}
