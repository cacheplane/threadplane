import { afterEach, expect, it } from 'vitest';
import { controlledSession } from './testing/controlled-session';
import type { StreamEvent } from './transport.types';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

const state = (content: unknown): StreamEvent => ({
  type: 'values',
  data: {
    messages: [
      {
        type: 'ai',
        id: 'answer',
        content,
        additional_kwargs: { generative_ui_format: 'answer-ui' },
      },
    ],
  },
});

// A graph may write a message again under its id in a later step of the same
// run, as the chat example does to correct one interactive block.
it('replaces a streamed answer that a later step of the run corrects, before the answer completes', async () => {
  const f = controlledSession();
  cleanups.push(() => f.session.dispose());
  const answer = () => f.session.getSnapshot().messages.at(-1)!;
  const run = f.session.submit('Go');
  await f.started();
  await f.emit({
    type: 'messages',
    data: [{ type: 'AIMessageChunk', id: 'answer', content: 'One (two' }],
    messages: [{ type: 'AIMessageChunk', id: 'answer', content: 'One (two' }],
    messageMetadata: { langgraph_node: 'generate' },
  } as StreamEvent);
  expect(answer().content).toBe('One (two');
  await f.emit(state('One (two'));
  const { generation } = answer().delivery;

  // Not an extension of what was streamed: a character in the middle changed.
  await f.emit(state('One [two'));
  expect(
    f.session.getSnapshot().messages.filter((m) => m.role === 'assistant')
  ).toHaveLength(1);
  // Still the same delivery, so no completed answer ever changes.
  expect(answer()).toMatchObject({
    id: 'answer',
    content: 'One [two',
    delivery: { phase: 'streaming', generation },
  });

  f.streams[0].finish();
  expect(await run).toBe('success');
  expect(answer()).toMatchObject({
    content: 'One [two',
    delivery: { phase: 'complete', outcome: 'success', generation },
  });
});
