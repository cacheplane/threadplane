import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AIMessage,
  AIMessageChunk,
  ChatMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import { END, MessagesAnnotation, START, StateGraph } from '@langchain/langgraph';
import { describe, expect, it, vi } from 'vitest';
import {
  answerUiNode,
  answerUiMessages,
  createAnswerUi,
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
const { selectFormat, answerGuard, anthropic } = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL(
        '../../../packages/threadplane-middleware/tests/fixtures/generative-ui.json',
        import.meta.url
      )
    ),
    'utf8'
  )
) as {
  selectFormat: SelectCase[];
  answerGuard: GuardCase[];
  anthropic: {
    complete: GuardCase['message'];
    text: string;
    rejected: Pick<GuardCase, 'name' | 'message'>[];
  };
};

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

  it('composes one local prompt while preserving multipart content and tool messages', async () => {
    const ui = createAnswerUi({ defaultCapabilities: ['geometry'] });
    const messages = [
      new SystemMessage({ id: 'p', content: [{ type: 'text', text: 'Host' }] }),
      new HumanMessage({ content: [{ type: 'text', text: 'SQL' }, { type: 'image_url', image_url: 'local' }] }),
      new AIMessage({ content: '', tool_calls: [{ id: 'k', name: 'query', args: { answerUi: 'records' } }] }),
      new ToolMessage({ tool_call_id: 'k', content: 'Use records' }),
    ];
    const input = answerUiMessages({ messages, prepared: ui.prepare(), system: 'Host' });
    expect(input[0].text.match(/Host(?=Respond)/g)).toHaveLength(1);
    expect(input[0].id).toBe('p');
    expect(input[0].text).toContain('slice:');
    expect(input[0].text).not.toContain('lineage:');
    expect(messages[0].text).toBe('Host');
    messages.slice(1).forEach((m, i) => expect(input[i + 1]).toBe(m));
    const model = modelReturning(new AIMessage({ id: 'reply', content: '3' }));
    const onPrepare = vi.fn();
    await answerUiNode(model, { ui, selection: () => ({ capabilities: [] }), onPrepare })({ messages }, {});
    expect(onPrepare).toHaveBeenCalledWith(expect.objectContaining({ source: 'plan', capabilities: [] }));
    await answerUiNode(model)(state, {});
    expect(model.invoke).toHaveBeenCalledTimes(2);
  });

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

  it('resolves instructions anew from only the last three human turns, in order', async () => {
    const result = new AIMessage({ id: 'run-1', content: 'Answer' });
    const sent: BaseMessage[][] = [];
    const model = {
      async invoke(messages: BaseMessage[]) {
        sent.push(messages);
        return result;
      },
    };
    const resolve = vi.fn((questions: readonly string[] = []) =>
      questions.at(-1) ? 'Text rules' : 'Default rules'
    );
    const node = answerUiNode(model, resolve);
    const image = { type: 'image_url', image_url: { url: 'https://example.org/img' } } as const;
    const messages = [
      new HumanMessage('Older'),
      new HumanMessage('First'),
      new SystemMessage('System'),
      new ChatMessage('Second', 'user'),
      new ChatMessage('Other', 'assistant'),
      new AIMessage('Assistant'),
      new ToolMessage({ content: 'Tool', tool_call_id: 'call-1' }),
      new HumanMessage({
        content: [{ type: 'text', text: 'Third ' }, image, { type: 'text', text: 'turn' }],
      }),
    ];
    const update = await node({ messages }, {});
    const next = [...messages, result, new HumanMessage({ content: [image] })];
    await node({ messages: next }, {});
    await node({ messages: [] }, {});
    expect(resolve.mock.calls).toEqual([
      [['First', 'Second', 'Third turn']],
      [['Second', 'Third turn', '']],
      [[]],
    ]);
    expect(sent.map(([first]) => first.text)).toEqual([
      'Text rules',
      'Default rules',
      'Default rules',
    ]);
    expect(sent[0].slice(1)).toEqual(messages);
    expect(sent[1].slice(1)).toEqual(next);
    expect(update.messages).toEqual([result]);
  });

  it('bounds each question by Unicode code points without shortening the model input', async () => {
    const tail = '🍏'.repeat(8191) + '?';
    const question = new HumanMessage('Discard' + tail);
    const model = modelReturning(new AIMessage({ id: 'run-1', content: 'Answer' }));
    const resolve = vi.fn(() => 'Format rules');
    await answerUiNode(model, resolve)({ messages: [question] }, {});
    expect(resolve).toHaveBeenCalledWith([tail]);
    expect(question.text).toBe('Discard' + tail);
  });

  const block = '```answer-ui-v1\nprivate source\n```';
  async function callsFor(...messages: BaseMessage[]) {
    const resolve = vi.fn(() => 'Format rules');
    const model = modelReturning(new AIMessage({ id: 'run-1', content: 'Answer' }));
    await answerUiNode(model, resolve)({ messages }, {});
    return resolve.mock.calls;
  }
  const first = new HumanMessage('First');
  const last = new HumanMessage('Last');

  it('reports just a flag for the final AI reply of the preceding user turn', async () => {
    const calls = await callsFor(
      new ChatMessage('First', 'user'),
      new AIMessage({ content: '', tool_calls: [{ name: 'read', args: {}, id: '1' }] }),
      new ToolMessage({ content: 'Tool', tool_call_id: '1' }),
      new AIMessage({
        content: [
          { type: 'text', text: 'Explanation\r\n~~~ threadplane-' },
          { type: 'text', text: 'ui-v1\rprivate source\r  ~~~~\t' },
        ],
      }),
      new SystemMessage('Instructions'),
      last
    );
    expect(calls).toEqual([[['First', 'Last'], { previousBlock: true }]]);
  });

  it('ignores examples inside other fences and requires an explicit top-level close', async () => {
    for (const text of [
      '~~~md\n' + block + '\n~~~', ' ' + block, '> ' + block,
      '````md\n' + block + '\n````', '~~~~~md\n~~~~\n' + block,
      '`````md\n````` suffix\n' + block.replace('answer-ui', 'threadplane-ui'),
      block.replace('v1', 'v1 example'), block.replace('v1', 'v2'),
      block.slice(0, -3), block.slice(0, -3) + '~~~', block + ' tail',
      block.replace('private source', ' '),
    ]) {
      expect(await callsFor(first, new AIMessage(text), last)).toEqual([[['First', 'Last']]]);
    }
    for (const example of ['~~~js\ncode\n~~~', '````md\n' + block + '\n`````'])
      expect(await callsFor(first, new AIMessage(example + '\n' + block), last))
        .toEqual([[['First', 'Last'], { previousBlock: true }]]);
  });

  it('never reaches back past a missing, nonfinal or ineligible reply', async () => {
    const tool = new ToolMessage({ content: block, tool_call_id: '1' });
    const interrupted = [
      { finish_reason: 'stop', stopReason: 'LENGTH' },
      { status: 'incomplete' },
      { incomplete_details: {} },
    ];
    for (const messages of [
      [],
      [new AIMessage('Words')],
      [new ChatMessage(block, 'assistant')],
      [tool],
      [new AIMessage(block), new AIMessage('Words')],
      [new AIMessage(block), tool],
      [new AIMessageChunk(block)],
      [new AIMessage({ content: [{ type: 'reasoning', text: block }] })],
      [new AIMessage({ content: block, tool_calls: [{ name: 'read', args: {}, id: '1' }] })],
      [new AIMessage({ content: block, invalid_tool_calls: [{ name: 'bad', args: '{' }] })],
      ...interrupted.map((response_metadata) => [new AIMessage({ content: block, response_metadata })]),
    ]) {
      expect(await callsFor(new HumanMessage('Older'), new AIMessage(block), first, ...messages, last))
        .toEqual([[['Older', 'First', 'Last']]]);
    }
    expect(await callsFor(new AIMessage(block), last)).toEqual([[['Last']]]);
    expect(await callsFor(first, last, new AIMessage(block), tool)).toEqual([[['First', 'Last']]]);
  });

  it('bounds all prior response text together in UTF-16 units before scanning', async () => {
    const prefix = block + '\n🍏';
    const reply = (extra: number) =>
      new AIMessage({
        content: [
          { type: 'text', text: prefix },
          { type: 'text', text: 'a'.repeat(65_536 - prefix.length + extra) },
        ],
      });
    expect(await callsFor(first, reply(0), last))
      .toEqual([[['First', 'Last'], { previousBlock: true }]]);
    expect(await callsFor(first, reply(1), last)).toEqual([[['First', 'Last']]]);
  });

  it('rejects blank per-turn instructions before invoking the model', async () => {
    const model = modelReturning(new AIMessage({ id: 'run-1', content: 'Answer' }));
    const node = answerUiNode(model, () => ' \n');
    await expect(node(state, {})).rejects.toThrow('Missing interactive answer instructions');
    expect(model.invoke).not.toHaveBeenCalled();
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

describe('answerUiNode in a graph', () => {
  const input = { messages: [new HumanMessage({ id: 'human-1', content: 'Plan a trip' })] };

  function graph(
    model: Parameters<typeof answerUiNode>[0] = new FakeListChatModel({
      responses: ['hello world'],
    }),
    compile?: (text: string) => void
  ) {
    return new StateGraph(MessagesAnnotation)
      .addNode('answer', answerUiNode(model, 'Format rules', { compile }))
      .addEdge(START, 'answer')
      .addEdge('answer', END)
      .compile();
  }

  it('compiles only the visible Anthropic text and keeps the full provider message', async () => {
    const reply = new AIMessage(anthropic.complete);
    const compile = vi.fn((text: string) => {
      // Run the real first-frame check directly from source, even before packaging.
      const output = execFileSync(
        process.execPath,
        [
          '--import',
          'tsx',
          'libs/answer-ui/package/cli.ts',
          'check-message',
          '--json',
          '-',
        ],
        {
          cwd: new URL('../../../', import.meta.url),
          input: text,
          encoding: 'utf8',
          timeout: 30_000,
        }
      );
      expect(JSON.parse(output)).toMatchObject({ blocks: 1, diagnostics: [] });
    });
    const state = await graph(modelReturning(reply), compile).invoke(input);
    expect(compile.mock.calls).toEqual([[anthropic.text]]);
    expect(state.messages).toEqual([
      ...input.messages,
      new AIMessage(anthropic.complete),
    ]);
  }, 35_000);

  it.each(anthropic.rejected)(
    'rejects Anthropic $name before compiling',
    async ({ message }) => {
      const compile = vi.fn();
      const app = graph(modelReturning(new AIMessage(message)), compile);
      await expect(app.invoke(input)).rejects.toThrow(
        'Expected a complete interactive answer'
      );
      expect(compile).not.toHaveBeenCalled();
    }
  );

  // A model that reports no provider ID only gets one from the run.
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
