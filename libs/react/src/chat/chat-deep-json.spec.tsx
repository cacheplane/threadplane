import { cleanup, fireEvent, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type Message,
  type ToolCall,
} from '@threadplane/core';
import * as json from '@threadplane/content/json';
import { createMessageContent } from '@threadplane/content/messages';
import { A2uiMessageSurfaces } from '../a2ui/index';
import {
  ask,
  createClientTools,
  MessageList,
  sessionSubagents,
  type MessageGenerativeUi,
} from './index';

vi.mock('@threadplane/content/json', async (original) => {
  const module = await original<typeof import('@threadplane/content/json')>();
  return { ...module, createJson: vi.fn(module.createJson) };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const LEVELS = 100_000;
const nest = '['.repeat(LEVELS) + ']'.repeat(LEVELS);
const card = '"card":{"type":"Card","props":{"title":"Ops"}}';
const message = (id: string, content: string, streaming = false): Message => ({
  id,
  role: 'assistant',
  content,
  delivery: streaming ? streamingDelivery('g') : completeDelivery('g', 'success'),
});
const registry: NonNullable<MessageGenerativeUi['registry']> = {
  Card: (view) => <section data-view="card">{String(view.props['title'])}</section>,
};
const show = (
  content: string,
  streaming: boolean,
  generativeUi: MessageGenerativeUi = { registry }
) => {
  const list = (value: string, live: boolean) => (
    <MessageList
      rows={projector.project({
        status: live ? 'running' : 'idle',
        messages: [
          message('before', 'An earlier answer'),
          message('deep', value, live),
          message('after', 'A later answer'),
        ],
        toolCalls: [],
      })}
      generativeUi={generativeUi}
      messageActions
    />
  );
  const projector = createMessageContent();
  const view = render(list(content, streaming));
  return {
    view,
    update: (value: string, live: boolean) => view.rerender(list(value, live)),
    kinds: () =>
      [...view.container.querySelectorAll('.tp-chat-generative-ui')].map(
        (node) => node.getAttribute('data-kind')
      ),
    neighbours: () => {
      expect(view.container.textContent).toContain('An earlier answer');
      expect(view.container.textContent).toContain('A later answer');
    },
  };
};

describe('JSON nested past the limit in the transcript', () => {
  it.each([
    ['a value of JSON that is not a spec', `{"answer":${nest}}`],
    ['a prop of the root element', `{"root":"card","elements":{"card":{"type":"Card","props":{"x":${nest}}}}}`],
    ['a member before the elements', `{"root":"card","state":{"x":${nest}},"elements":{${card}}}`],
  ])('shows a finished message as text with its actions: %s', async (_name, content) => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => undefined);
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator), { clipboard: { writeText } })
    );
    const { view, kinds, neighbours } = show(content, false);
    expect(kinds()).toEqual([]);
    neighbours();
    expect(view.container.textContent).toContain(content.slice(0, 8));
    const copies = view.getAllByRole('button', { name: 'Copy' });
    expect(copies).toHaveLength(3);
    fireEvent.click(copies[1]);
    expect(writeText).toHaveBeenCalledWith(content);
  });

  it('keeps the surface of a spec whose later element is too deep, like one with a syntax error there', () => {
    const start = `{"root":"card","elements":{${card},"b":{"type":"Card","props":{"x":`;
    for (const rest of [`${nest}}}}}`, 'oops}}}}']) {
      for (const streaming of [true, false]) {
        const { view, kinds, neighbours } = show(start + rest, streaming);
        expect(kinds()).toEqual(['spec']);
        expect(view.container.querySelectorAll('[data-view="card"]')).toHaveLength(1);
        neighbours();
        cleanup();
      }
    }
  });

  it('streams past the limit and settles without an error', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const start = '{"root":"card","elements":{"card":{"type":"Card","props":{"x":';
    const { view, update, kinds, neighbours } = show(start, true, {
      registry,
      progressive: true,
    });
    expect(kinds()).toEqual(['spec']);
    for (const length of [100, 128, 200, 5000, LEVELS]) {
      update(start + '['.repeat(length), true);
      expect(kinds()).toEqual(['spec']);
      neighbours();
    }
    update(start + nest + '}}}}', false);
    neighbours();
    expect(view.container.querySelector('[data-view="card"]') !== null).toBe(
      kinds().includes('spec')
    );
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('refuses an A2UI frame and keeps the rest of the transcript', () => {
    const frame = `{"version":"1.0","createSurface":{"surfaceId":"s","x":${nest}}}\n`;
    for (const streaming of [true, false]) {
      const { view, neighbours } = show(`---a2ui_JSON---\n${frame}`, streaming, {
        renderA2ui: (content) => <A2uiMessageSurfaces content={content} />,
      });
      neighbours();
      expect(view.container.querySelector('[data-kind="a2ui"]')).not.toBeNull();
      cleanup();
    }
  });

  it('shows a tool call whose arguments or result nest too deep', () => {
    const projector = createMessageContent();
    const value = JSON.parse(nest);
    const call = (fields: object) =>
      ({ id: 'c', name: 'lookup', ...fields }) as unknown as ToolCall;
    for (const toolCall of [
      call({ status: 'running', args: { x: value } }),
      call({ status: 'complete', args: { x: value }, result: { y: value } }),
      call({ status: 'complete', args: {}, result: nest }),
    ]) {
      const view = render(
        <MessageList
          rows={projector.project({
            status: 'idle',
            messages: [
              { ...message('a', 'An earlier answer'), toolCallIds: ['c'] } as Message,
              message('after', 'A later answer'),
            ],
            toolCalls: [toolCall],
          })}
        />
      );
      expect(view.container.textContent).toContain('An earlier answer');
      expect(view.container.textContent).toContain('A later answer');
      cleanup();
    }
  });
});

describe('tool values nested past what JSON.stringify can write', () => {
  const value = JSON.parse(nest);

  it('names the kind of a child agent\'s arguments and result', () => {
    const [card] = sessionSubagents([
      {
        id: 'c',
        name: 'researcher',
        toolCallId: 'task',
        status: 'complete',
        messages: [{ ...message('a', 'Found two'), toolCallIds: ['call'] } as Message],
        toolCalls: [
          { id: 'call', name: 'search', args: { x: value }, status: 'complete', result: value },
        ],
      } as unknown as Parameters<typeof sessionSubagents>[0][number],
    ]);
    expect(card.messages[0].activities?.[0]).toMatchObject({
      argumentsText: '[object Object]',
      resultText: '[object Array]',
    });
  });

  it('still asks the person about a call with such arguments', async () => {
    const tools = createClientTools({
      confirm: ask<{ x: string[] }, { yes: boolean }>({
        description: 'Confirm.',
        render: ({ toolCallId, answer }) => (
          <button type="button" onClick={() => answer({ yes: true })}>{toolCallId}</button>
        ),
      }),
    });
    const call = { id: 'call', name: 'confirm', args: { x: value }, status: 'pending' } as const;
    // Before the handler starts there is nothing to answer, and nothing throws.
    expect(tools.render(call)).toBeUndefined();
    const answered = tools.tools.confirm.handler(
      { x: value },
      { signal: new AbortController().signal } as never
    );
    const view = render(<>{tools.render(call)}</>);
    fireEvent.click(view.getByRole('button', { name: 'call' }));
    expect(await answered).toEqual({ yes: true });
  });
});

describe('a streaming spec', () => {
  it.each([false, true])('is parsed by one document per generation (strict mode: %s)', (strict) => {
    const create = vi.mocked(json.createJson);
    const projector = createMessageContent();
    const rows = (content: string, live: boolean, generation = 'g') =>
      projector.project({
        status: 'running',
        messages: [
          {
            ...message('a', content),
            delivery: live
              ? streamingDelivery(generation)
              : completeDelivery(generation, 'success'),
          } as Message,
        ],
        toolCalls: [],
      });
    const element = (content: string, live: boolean, generation?: string) => {
      const list = (
        <MessageList rows={rows(content, live, generation)} generativeUi={{ registry }} />
      );
      return strict ? <StrictMode>{list}</StrictMode> : list;
    };
    const content = `{"root":"card","elements":{${card}}}`;
    const view = render(element(content.slice(0, 1), true));
    // Strict mode renders a new row twice and may keep either pass's document.
    view.rerender(element(content.slice(0, 2), true));
    const first = create.mock.calls.length;
    expect(first).toBeLessThanOrEqual(strict ? 2 : 1);
    for (let end = 3; end < content.length; end++)
      view.rerender(element(content.slice(0, end), true));
    view.rerender(element(content, false));
    // The finished text releases the document, and strict mode reads it twice.
    expect(create.mock.calls.length).toBe(first + (strict ? 1 : 0));
    expect(view.container.querySelector('[data-view="card"]')?.textContent).toBe('Ops');
    // Another answer under the same message starts over.
    const other = content.replace('Ops', 'Sales');
    view.rerender(element(other, false, 'h'));
    expect(view.container.querySelector('[data-view="card"]')?.textContent).toBe('Sales');
  });

  it('follows content that is replaced rather than extended', () => {
    const { view, update } = show(`{"root":"card","elements":{${card}`, true);
    const text = () => view.container.querySelector('[data-view="card"]')?.textContent;
    expect(text()).toBe('Ops');
    update(`{"root":"card","elements":{${card.replace('Ops', 'New')}`, true);
    expect(text()).toBe('New');
    update('Prose now', true);
    expect(text()).toBeUndefined();
    update(`{"root":"card","elements":{${card}}}`, false);
    expect(text()).toBe('Ops');
  });
});
