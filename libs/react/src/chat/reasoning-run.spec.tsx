import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
import { createMarkdown } from '@threadplane/content/markdown';
import { createMessageContent } from '@threadplane/content/messages';
import { MessageList, Reasoning } from './index';

afterEach(cleanup);

const msg = (id: string, extra: Partial<Message> = {}): Message =>
  Object.freeze({
    id,
    role: 'assistant',
    content: '',
    delivery: completeDelivery(id, 'success'),
    ...extra,
  }) as Message;
const snap = (messages: readonly Message[]): AgentSnapshot =>
  Object.freeze({
    status: 'idle',
    messages: Object.freeze([...messages]),
    toolCalls: Object.freeze([]),
  }) as AgentSnapshot;
const turn = (last: Partial<Message> = {}) => [
  msg('u', { role: 'user', content: 'Ask' }),
  msg('a', { reasoning: 'Plan', reasoningDurationMs: 1000 }),
  msg('t', { role: 'tool', content: 'result' }),
  msg('b', {
    reasoning: 'Check',
    reasoningDurationMs: 3200,
    content: 'Answer',
    ...last,
  }),
];
const toggles = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.tp-reasoning__toggle')).map(
    (button) => button.textContent?.replace(/^[▸▾]\s*/, '')
  );

describe('Reasoning steps', () => {
  const document = createMarkdown(
    { generation: 'g', phase: 'complete', content: 'Why' },
    { violationPolicy: 'rebuild' }
  ).getSnapshot();
  it.each([
    [{ steps: 3, durationMs: 4200 }, 'Thought for 4s · 3 steps'],
    [{ steps: 3 }, 'Thought in 3 steps'],
    [{ steps: 1, durationMs: 4200 }, 'Thought for 4s'],
    [{ steps: 1 }, 'Show reasoning'],
    [{ steps: Number.NaN }, 'Show reasoning'],
    [{ steps: 2, label: 'Analysis' }, 'Analysis'],
  ])('labels %j as %s', (props, label) => {
    const view = render(<Reasoning snapshot={document} {...props} />);
    expect(view.getByRole('button', { name: label })).toBeTruthy();
  });
  it('says Thinking while a multi-step document streams', () => {
    const streaming = createMarkdown(
      { generation: 'g', phase: 'streaming', content: 'Why' },
      { violationPolicy: 'rebuild' }
    ).getSnapshot();
    const view = render(
      <Reasoning snapshot={streaming} steps={2} durationMs={1000} />
    );
    expect(view.getByRole('button', { name: 'Thinking…' })).toBeTruthy();
  });
});

describe('MessageList reasoning runs', () => {
  it('shows one disclosure for a multi-step turn, on its first step', () => {
    const content = createMessageContent();
    const view = render(<MessageList rows={content.project(snap(turn()))} />);
    expect(toggles(view.container)).toEqual(['Thought for 4s · 2 steps']);
    const first = view.container.querySelectorAll('article')[1];
    expect(first.querySelector('.tp-reasoning')).toBeTruthy();
    fireEvent.click(
      view.getByRole('button', { name: 'Thought for 4s · 2 steps' })
    );
    const body = view.getByRole('region', { name: 'Reasoning' });
    expect(
      Array.from(body.querySelectorAll('p')).map((node) => node.textContent)
    ).toEqual(['Plan', 'Check']);
    content.dispose();
  });

  it('shows the duration of a single step and no count', () => {
    const content = createMessageContent();
    const view = render(
      <MessageList
        rows={content.project(
          snap([msg('a', { reasoning: 'Plan', reasoningDurationMs: 61000 })])
        )}
      />
    );
    expect(toggles(view.container)).toEqual(['Thought for 1m 1s']);
    content.dispose();
  });

  it('stays closed while a later step streams and keeps the joined text', () => {
    const content = createMessageContent();
    const view = render(
      <MessageList
        rows={content.project(
          snap(
            turn({
              reasoning: 'Che',
              reasoningDurationMs: undefined,
              content: '',
              delivery: streamingDelivery('b'),
            })
          )
        )}
      />
    );
    expect(toggles(view.container)).toEqual(['Thinking…']);
    expect(view.queryByRole('region', { name: 'Reasoning' })).toBeNull();
    expect(
      view.container.querySelector('.tp-reasoning__body')?.textContent
    ).toBe('PlanChe');
    view.rerender(<MessageList rows={content.project(snap(turn()))} />);
    expect(toggles(view.container)).toEqual(['Thought for 4s · 2 steps']);
    content.dispose();
  });

  it('closes when the answer starts, before the run ends', () => {
    const content = createMessageContent();
    const list = (last: Partial<Message>) => (
      <MessageList rows={content.project(snap([turn(last)[3]]))} />
    );
    const delivery = streamingDelivery('b');
    const view = render(list({ content: '', delivery }));
    expect(view.getByRole('region', { name: 'Reasoning' })).toBeTruthy();
    view.rerender(list({ content: 'The', delivery }));
    expect(view.queryByRole('region', { name: 'Reasoning' })).toBeNull();
    expect(toggles(view.container)).toEqual(['Thought for 3s']);
    // A reader who opens it now keeps it open to the end.
    fireEvent.click(view.getByRole('button', { name: 'Thought for 3s' }));
    view.rerender(list({}));
    expect(view.getByRole('region', { name: 'Reasoning' })).toBeTruthy();
    expect(toggles(view.container)).toEqual(['Thought for 3s']);
    content.dispose();
  });

  // What the first step's tool shows is below the panel, and may be in use.
  it.each([false, true])(
    'moves nothing below it when a second step thinks and answers, opened by the reader: %s',
    (opened) => {
      const content = createMessageContent();
      const called = {
        reasoning: 'Plan',
        reasoningDurationMs: 1000,
        toolCallIds: ['c'],
      };
      const thinking = { reasoning: 'Che', delivery: streamingDelivery('b') };
      const list = (...steps: Message[]) => (
        <MessageList rows={content.project(snap(steps))} />
      );
      const view = render(
        list(msg('a', { reasoning: 'Pl', delivery: streamingDelivery('a') }))
      );
      const open = () =>
        view.container
          .querySelector('.tp-reasoning__toggle')
          ?.getAttribute('aria-expanded');
      expect(open()).toBe('true');
      view.rerender(list(msg('a', called)));
      expect(open()).toBe('false');
      if (opened)
        fireEvent.click(view.getByRole('button', { name: 'Thought for 1s' }));
      const tool = msg('t', { role: 'tool', content: 'result' });
      for (const second of [
        thinking,
        { ...thinking, toolCallIds: ['d'], reasoningDurationMs: 3000 },
        { ...thinking, content: 'Answer', reasoningDurationMs: 3000 },
      ]) {
        view.rerender(list(msg('a', called), tool, msg('b', second)));
        expect(open()).toBe(String(opened));
      }
      expect(toggles(view.container)).toEqual(['Thought for 4s · 2 steps']);
      content.dispose();
    }
  );

  it('shows each step on its own message when merging is off', () => {
    const content = createMessageContent();
    const view = render(
      <MessageList
        rows={content.project(snap(turn()))}
        mergeReasoning={false}
      />
    );
    expect(toggles(view.container)).toEqual([
      'Thought for 1s',
      'Thought for 3s',
    ]);
    content.dispose();
  });
});
