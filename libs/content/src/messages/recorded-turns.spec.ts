import { describe, expect, it } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type Message,
} from '@threadplane/core';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Shared read-only parity data for content, React chat and Angular chat; specs are excluded from the package.
import recorded from '../../../../fixtures/generative-ui/turns.json';
import { createMessageParts } from '../message-parts/index.js';
import {
  a2uiMarker,
  classifyMessageContent,
  createMessageContent,
  type AnswerUiPart,
} from './index.js';

interface Turn {
  readonly name: string;
  readonly role: Message['role'];
  readonly content: string;
  readonly phase: 'streaming' | 'complete';
  readonly outcome?: 'success' | 'error' | 'aborted' | 'paused';
  readonly authorized: boolean;
  readonly toolCallIds?: readonly string[];
  readonly expect: {
    readonly format: 'pending' | 'markdown' | 'json-render' | 'a2ui';
    readonly surface: boolean;
    readonly parts: readonly string[];
    readonly phases?: readonly string[];
    readonly reasons?: readonly string[];
    readonly copyText?: string;
  };
}

// The parity fixture shared with React chat and Angular chat.
const { turns } = recorded as { readonly turns: readonly Turn[] };

function project(turn: Turn) {
  const message = {
    id: 'm',
    role: turn.role,
    content: turn.content,
    delivery:
      turn.phase === 'streaming'
        ? streamingDelivery('g')
        : completeDelivery('g', turn.outcome ?? 'success'),
    ...(turn.toolCallIds ? { toolCallIds: turn.toolCallIds } : {}),
    ...(turn.role === 'tool' ? { toolCallId: 'call_0' } : {}),
  } as Message;
  const [row] = createMessageContent({
    answerUi: () => turn.authorized,
    parts: createMessageParts,
  }).project({ status: 'idle', messages: [message], toolCalls: [] });
  return row.presentation;
}

describe('recorded turns', () => {
  it('has turns to assert', () => {
    expect(turns.length).toBeGreaterThan(0);
  });

  it.each(turns.map((turn) => [turn.name, turn] as const))(
    '%s',
    (_name, turn) => {
      const presentation = project(turn);
      const { expect: recorded } = turn;
      expect(presentation.format).toBe(recorded.format);
      expect(presentation.surface).toBe(recorded.surface);
      expect(presentation.placement).toBe(
        recorded.surface ? 'message' : 'inline'
      );
      expect(presentation.parts.map((part) => part.type)).toEqual(
        recorded.parts
      );
      const blocks = presentation.parts.filter(
        (part): part is AnswerUiPart => part.type === 'answer-ui'
      );
      expect(blocks.map((block) => block.phase)).toEqual(recorded.phases ?? []);
      expect(blocks.flatMap((block) => block.reason ?? [])).toEqual(
        recorded.reasons ?? []
      );
      if (recorded.copyText !== undefined)
        expect(presentation.copyText).toBe(recorded.copyText);

      // The classifier alone agrees for an assistant message. Other roles
      // are never classified: they are Markdown whatever they hold.
      const { kind } = classifyMessageContent(turn.content, turn.phase);
      if (turn.role === 'assistant') expect(kind).toBe(recorded.format);
      else expect(recorded.format).toBe('markdown');
      if (recorded.format === 'a2ui')
        expect(presentation.parts[0]).toMatchObject({
          source: turn.content.slice(a2uiMarker().length),
        });
    }
  );
});
