import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { AgentSnapshot, Message } from '@threadplane/core';
import { createMessageContent } from '@threadplane/content/messages';
import { MessageList } from './index';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Only integration tests compose the actual private native owner.
import {
  projectMessages,
  projectToolCalls,
} from '../../../ag-ui/src/runtime/message-projection';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Only integration tests compose the actual private native owner.
import {
  initialObservation,
  type Observation,
} from '../../../ag-ui/src/runtime/session-observation';

afterEach(cleanup);

const native = (extra: Partial<Observation> = {}): Observation =>
  Object.freeze({
    ...initialObservation([
      { id: 'u', role: 'user', content: 'Ask' },
      { id: 'r1', role: 'reasoning', content: 'Plan the search.' },
      {
        id: 'a1',
        role: 'assistant',
        toolCalls: [
          {
            id: 'call',
            type: 'function',
            function: { name: 'search', arguments: '{"q":"tea"}' },
          },
        ],
      },
      { id: 't', role: 'tool', content: 'Result', toolCallId: 'call' },
      { id: 'r2', role: 'reasoning', content: 'Compare the sources.' },
      { id: 'a2', role: 'assistant', content: 'The answer is 42.' },
    ]),
    ...extra,
  });
function rows(snapshot: Observation) {
  const content = createMessageContent();
  const core: AgentSnapshot = {
    status: snapshot.status,
    messages: projectMessages(snapshot),
    toolCalls: projectToolCalls(snapshot),
  };
  return { content, rows: content.project(core) };
}

describe('MessageList over projected AG-UI messages', () => {
  it('shows a multi-step turn as one reasoning disclosure with the measured time', () => {
    const view = rows(
      native({ reasoningDurations: { r1: 1_200, r2: 3_100 } })
    );
    const { container } = render(<MessageList rows={view.rows} />);
    const toggles = container.querySelectorAll('.tp-reasoning__toggle');
    expect(toggles).toHaveLength(1);
    expect(toggles[0].textContent).toMatch(/Thought for 4s · 2 steps$/);
    expect(container.textContent).toContain('The answer is 42.');
    expect(container.textContent).toContain('Ask');
    view.content.dispose();
  });

  it('labels restored reasoning without a time and running reasoning as in progress', () => {
    const restored = rows(native());
    const first = render(<MessageList rows={restored.rows} />);
    expect(
      first.container.querySelector('.tp-reasoning__toggle')?.textContent
    ).toMatch(/Thought in 2 steps$/);
    first.unmount();
    restored.content.dispose();
    const running = native({ status: 'running' });
    // Until the answer's own text begins.
    for (const [transcript, label] of [
      [running.transcript.slice(0, -1), /Thinking…$/],
      [running.transcript, /Thought in 2 steps$/],
    ] as const) {
      const live = rows({ ...running, transcript });
      const { container, unmount } = render(
        <MessageList rows={live.rows} running />
      );
      expect(
        container.querySelector('.tp-reasoning__toggle')?.textContent
      ).toMatch(label);
      unmount();
      live.content.dispose();
    }
  });

  it.each(['AG-UI', 'LangGraph'])(
    'keeps the panel the reader opened, and its focus, when the answer starts over %s',
    (adapter) => {
      const all = native({ status: 'running' });
      const steps = [all.transcript.slice(0, 2), all.transcript];
      const content = createMessageContent();
      let messages: readonly Message[] = [];
      const project = (transcript: Observation['transcript']) => {
        messages = projectMessages({ ...all, transcript }, messages);
        // LangGraph gives a message its ID with the first chunk, and every
        // message of a run the same generation.
        if (adapter === 'LangGraph')
          messages = messages.map((message) => ({
            ...message,
            ...(message.id === 'r1' && { id: 'a1' }),
            delivery: { ...message.delivery, generation: 'run' },
          }));
        return content.project({ status: 'running', messages, toolCalls: [] });
      };
      const view = render(<MessageList rows={project(steps[0])} running />);
      const panel = () =>
        view.container.querySelector<HTMLElement>('.tp-reasoning__toggle');
      const toggle = panel();
      if (!toggle) throw new Error('no reasoning panel');
      toggle.focus();
      fireEvent.click(toggle);
      fireEvent.click(toggle);
      view.rerender(<MessageList rows={project(steps[1])} running />);
      expect(messages[1].id).toBe('a1');
      expect(panel()).toBe(toggle);
      expect(document.activeElement).toBe(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      // Its row stays that row in later projections.
      view.rerender(
        <MessageList
          rows={project([
            ...steps[1],
            { id: 'u2', role: 'user', content: 'More' },
          ])}
        />
      );
      expect(panel()).toBe(toggle);
      content.dispose();
    }
  );

  it('gives the step that called a tool its call, arguments and result', () => {
    const seen: unknown[] = [];
    const view = rows(native());
    const { container } = render(
      <MessageList
        rows={view.rows}
        renderToolCall={(call) => {
          seen.push(call);
          return <span data-testid="call">{call.name}</span>;
        }}
      />
    );
    expect(seen[0]).toEqual({
      id: 'call',
      name: 'search',
      args: { q: 'tea' },
      status: 'complete',
      result: 'Result',
    });
    expect(
      container.querySelectorAll('[data-testid="call"]').length
    ).toBeGreaterThan(0);
    // The tool record is a row of its own, linked to the same call.
    expect(view.rows.map((row) => row.role)).toEqual([
      'user',
      'assistant',
      'tool',
      'assistant',
    ]);
    expect(view.rows[2].toolCalls).toEqual(view.rows[1].toolCalls);
    view.content.dispose();
    // A call still waiting for its result while the session runs.
    const waiting = native({ status: 'running' });
    const running = rows(
      Object.freeze({ ...waiting, transcript: waiting.transcript.slice(0, 3) })
    );
    expect(running.rows[1].toolCalls).toEqual([
      { id: 'call', name: 'search', args: { q: 'tea' }, status: 'running' },
    ]);
    running.content.dispose();
  });
});
