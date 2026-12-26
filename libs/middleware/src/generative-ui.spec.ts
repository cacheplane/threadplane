import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import { END, MessagesAnnotation, START, StateGraph } from '@langchain/langgraph';
import { describe, expect, it, vi } from 'vitest';
import {
  answerUiNode,
  intelligentUIAnswer,
  selectGenerativeUiFormat,
  type GenerativeUiFormat,
} from './langgraph/index.js';

interface SelectCase {
  name: string;
  input: Parameters<typeof selectGenerativeUiFormat>[0];
  expected: GenerativeUiFormat;
}

interface GuardCase {
  name: string;
  message: ConstructorParameters<typeof AIMessage>[0] & object;
  error: string | null;
}

// The Python tests read this same file, so both languages are held to one table.
const { selectFormat, answerGuard } = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL(
        '../../../packages/threadplane-middleware/tests/fixtures/generative-ui.json',
        import.meta.url
      )
    ),
    'utf8'
  )
) as { selectFormat: SelectCase[]; answerGuard: GuardCase[] };

const FORMATS = ['a2ui', 'json-render', 'answer-ui', 'markdown', 'intelligent-ui'];
/** The former name and the current one are one format. */
const current = (format: string) => (format === 'intelligent-ui' ? 'answer-ui' : format);

function modelReturning(result: AIMessage) {
  return { invoke: vi.fn(async (): Promise<AIMessage> => result) };
}

it('keeps the former name of the node', () => {
  expect(intelligentUIAnswer).toBe(answerUiNode);
});

describe('selectGenerativeUiFormat', () => {
  it.each(selectFormat)('$name', ({ input, expected }) => {
    expect(selectGenerativeUiFormat(input)).toBe(expected);
  });

  it('never leaves allowed except for markdown', () => {
    for (const { input } of selectFormat) {
      const result = selectGenerativeUiFormat(input);
      expect(FORMATS).toContain(result);
      if (result !== 'markdown') expect(input.allowed).toContain(result);
    }
  });

  it('returns markdown or a format that is allowed and not ruled out by support, for every combination', () => {
    const preferences = [undefined, null, 'html', ...FORMATS];
    const supports = [
      undefined,
      [],
      ['a2ui'],
      ['json-render', 'markdown'],
      ['a2ui', 'answer-ui'],
      FORMATS,
    ];
    const alloweds = [
      [],
      ['a2ui'],
      ['markdown'],
      ['a2ui', 'json-render'],
      ['answer-ui', 'markdown'],
      FORMATS,
    ];
    const fallbacks = [undefined, 'html', ...FORMATS];
    let checked = 0;
    for (const preference of preferences) {
      for (const supported of supports) {
        for (const allowed of alloweds) {
          for (const fallback of fallbacks) {
            const input = { preference, supported, allowed, fallback } as SelectCase['input'];
            const result = selectGenerativeUiFormat(input);
            const readable =
              result === 'markdown' ||
              (allowed.includes(result) &&
                (supported === undefined || supported.map(current).includes(current(result))));
            expect(readable, `${JSON.stringify(input)} gave ${result}`).toBe(true);
            if (preference === 'markdown') expect(result).toBe('markdown');
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBe(8 * 6 * 6 * 7);
  });

  it('keeps enough shared cases', () => {
    expect(selectFormat.length).toBeGreaterThanOrEqual(20);
  });
});

describe('answerUiNode', () => {
  const state = { messages: [new HumanMessage('Plan a trip')] };

  it.each(answerGuard)('$name', async ({ message, error }) => {
    const result = new AIMessage(message);
    const node = answerUiNode(modelReturning(result), 'Format rules');
    if (error === null) {
      expect(await node(state, {})).toEqual({ messages: [result] });
    } else {
      await expect(node(state, {})).rejects.toThrow(error);
    }
  });

  it('keeps enough shared cases', () => {
    expect(answerGuard.length).toBeGreaterThanOrEqual(15);
  });

  it('rejects blank instructions', () => {
    const model = modelReturning(new AIMessage({ id: 'run-1', content: 'Answer' }));
    expect(() => answerUiNode(model, ' \n')).toThrow('Missing interactive answer instructions');
  });

  it('prepends the instructions for the model and returns only the original message', async () => {
    const result = new AIMessage({ id: 'run-1', content: 'Answer' });
    const model = modelReturning(result);
    const mine = { handleLLMEnd: () => undefined };
    const config = { tags: ['answer'], callbacks: [mine] };
    const update = await answerUiNode(model, 'Format rules')(state, config);
    const [sent, passed] = model.invoke.mock.calls[0] as unknown as [
      BaseMessage[],
      { tags: string[]; callbacks: unknown[] },
    ];
    expect(sent).toHaveLength(2);
    expect(sent[0]).toBeInstanceOf(SystemMessage);
    expect(sent[0].text).toBe('Format rules');
    expect(sent[1]).toBe(state.messages[0]);
    // The model gets the caller's config plus one handler that records the model run. The
    // caller's own config and callbacks are left as they were.
    expect(passed.tags).toBe(config.tags);
    expect(passed.callbacks).toHaveLength(2);
    expect(passed.callbacks[0]).toBe(mine);
    expect(config).toEqual({ tags: ['answer'], callbacks: [mine] });
    expect(update.messages).toHaveLength(1);
    expect(update.messages[0]).toBe(result);
    expect(update.messages[0].id).toBe('run-1');
  });

  it('compiles the answer text and rejects when the compiler does', async () => {
    const result = new AIMessage({ id: 'run-1', content: 'Answer' });
    const compile = vi.fn();
    await answerUiNode(modelReturning(result), 'Format rules', { compile })(state, {});
    expect(compile).toHaveBeenCalledWith('Answer');
    const failing = vi.fn(async () => {
      throw new Error('bad block');
    });
    await expect(
      answerUiNode(modelReturning(result), 'Format rules', { compile: failing })(state, {})
    ).rejects.toThrow('bad block');
  });

  it('does not compile an answer the guard rejects', async () => {
    const compile = vi.fn();
    const node = answerUiNode(modelReturning(new AIMessage({ content: 'Answer' })), 'Format rules', {
      compile,
    });
    await expect(node(state, {})).rejects.toThrow('message id');
    expect(compile).not.toHaveBeenCalled();
  });

  it('accepts a compile callback that is sync or async', async () => {
    const result = new AIMessage({ id: 'run-1', content: 'Answer' });
    const sync = vi.fn(() => undefined);
    const asynchronous = vi.fn(async () => undefined);
    await answerUiNode(modelReturning(result), 'Format rules', { compile: sync })(state, {});
    await answerUiNode(modelReturning(result), 'Format rules', { compile: asynchronous })(state, {});
    expect(sync).toHaveBeenCalledWith('Answer');
    expect(asynchronous).toHaveBeenCalledWith('Answer');
  });
});

// The cases above hand the guard a prebuilt message. These run a real chat model inside a
// graph, because a model that reports no provider ID only gets one from the run.
describe('answerUiNode in a graph with a real chat model', () => {
  const input = { messages: [new HumanMessage({ id: 'human-1', content: 'Plan a trip' })] };

  function graph(model = new FakeListChatModel({ responses: ['hello world'] })) {
    return new StateGraph(MessagesAnnotation)
      .addNode('answer', answerUiNode(model, 'Format rules'))
      .addEdge(START, 'answer')
      .addEdge('answer', END)
      .compile();
  }

  it('returns the answer under a run ID when the graph is invoked without token streaming', async () => {
    const state = await graph().invoke(input);
    expect(state.messages).toHaveLength(2);
    const answer = state.messages[1];
    expect(answer.text).toBe('hello world');
    expect(answer.id).toMatch(/^run-[0-9a-f-]{36}$/);
    expect(state.messages.some((message) => message instanceof SystemMessage)).toBe(false);
  });

  it('gives each run its own ID', async () => {
    const app = graph(new FakeListChatModel({ responses: ['one', 'two'] }));
    const first = (await app.invoke(input)).messages[1].id;
    const second = (await app.invoke(input)).messages[1].id;
    expect(first).toMatch(/^run-/);
    expect(second).toMatch(/^run-/);
    expect(second).not.toBe(first);
  });

  it('keeps the same ID under values-only and updates-only streaming', async () => {
    for (const streamMode of ['values', 'updates'] as const) {
      let last: unknown;
      for await (const chunk of await graph().stream(input, { streamMode })) last = chunk;
      const messages =
        streamMode === 'values'
          ? (last as { messages: BaseMessage[] }).messages
          : (last as { answer: { messages: BaseMessage[] } }).answer.messages;
      expect(messages[messages.length - 1].id).toMatch(/^run-[0-9a-f-]{36}$/);
    }
  });

  it('checkpoints the answer under the ID its tokens streamed under', async () => {
    const streamed = new Set<string | undefined>();
    let text = '';
    let final: { messages: BaseMessage[] } | undefined;
    for await (const [mode, chunk] of await graph().stream(input, {
      streamMode: ['messages', 'values'],
    })) {
      if (mode === 'messages') {
        const [message] = chunk as [BaseMessage, unknown];
        streamed.add(message.id);
        text += message.text;
      } else {
        final = chunk as { messages: BaseMessage[] };
      }
    }
    expect(text).toContain('hello world');
    expect(streamed.size).toBe(1);
    const [streamedId] = [...streamed];
    expect(streamedId).toMatch(/^run-/);
    expect(final?.messages[1].id).toBe(streamedId);
  });

  it('still rejects a model that returns no ID and reports no run', async () => {
    const app = new StateGraph(MessagesAnnotation)
      .addNode(
        'answer',
        answerUiNode(modelReturning(new AIMessage({ content: 'Answer' })), 'Format rules')
      )
      .addEdge(START, 'answer')
      .addEdge('answer', END)
      .compile();
    await expect(app.invoke(input)).rejects.toThrow('message id');
  });
});
