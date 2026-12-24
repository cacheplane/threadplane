import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import type { AgentDecision } from '@threadplane/core';
import { ChatDebug } from './chat-debug';
import { DebugDecisions } from './debug-decisions';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function record(over: Partial<AgentDecision> = {}): AgentDecision {
  return {
    id: 'd1',
    name: 'route',
    site: 'run',
    answers: {},
    outcome: { status: 'acted' },
    at: '2026-12-20T10:00:00.000Z',
    ...over,
  };
}

function view(decisions: readonly AgentDecision[]): HTMLElement {
  return render(<DebugDecisions decisions={decisions} />).container;
}

const answerLines = (el: HTMLElement) =>
  Array.from(el.querySelectorAll('.tp-debug__decision-answers li')).map((li) =>
    li.textContent?.replace(/\s+/g, ' ').trim()
  );

describe('DebugDecisions', () => {
  it('shows the empty copy', () => {
    expect(view([]).textContent).toBe(
      'No model decisions recorded on this thread.'
    );
  });

  it('renders a choice record with its choice and every option percent', () => {
    const el = view([
      record({
        version: '2',
        answers: {
          intent: {
            type: 'choice',
            choice: 'chat',
            probabilities: { chat: 0.9, search: 0.1 },
          },
        },
        outcome: { status: 'acted', selected: ['chat', 'x'] },
        model: 'm-1',
        latencyMs: 123,
      }),
    ]);
    expect(el.querySelector('.tp-debug__decision-name')?.textContent).toBe(
      'route v2'
    );
    expect(answerLines(el)).toEqual(['intent chat · chat 90% · search 10%']);
    expect(
      el.querySelector('.tp-debug__decision-outcome')?.textContent
    ).toBe('acted · chat, x');
    expect(el.querySelector('.tp-debug__decision-meta')?.textContent).toBe(
      'm-1 · 123 ms · 2026-12-20T10:00:00.000Z'
    );
    expect(el.querySelectorAll('li.tp-debug__decision').length).toBe(1);
  });

  it('renders yes/no and score answers', () => {
    const el = view([
      record({
        answers: {
          ok: { type: 'yesNo', probability: 0.824 },
          tone: { type: 'score', score: 2.5, probabilities: { a: 0.5, b: 0.5 } },
        },
      }),
    ]);
    expect(answerLines(el)).toEqual(['ok 82%', 'tone 2.50 · a 50% · b 50%']);
  });

  // The Angular tab's spec expects the same text for the same record.
  it('shows each score level probability in key order, and the request id', () => {
    const el = view([
      record({
        answers: {
          depth: { type: 'score', score: 1.4, probabilities: { '0': 0.1, '1': 0.4, '2': NaN } },
        },
        model: 'm-1',
        requestId: 'req_1',
        latencyMs: 123,
      }),
    ]);
    expect(answerLines(el)).toEqual(['depth 1.40 · 0 10% · 1 40% · 2 —']);
    expect(el.querySelector('.tp-debug__decision-meta')?.textContent).toBe(
      'm-1 · req_1 · 123 ms · 2026-12-20T10:00:00.000Z'
    );
  });

  it('tolerates a score answer with no probabilities by showing its JSON', () => {
    const el = view([record({ answers: { q: { type: 'score', score: 1 } as never } })]);
    expect(answerLines(el)).toEqual(['q {"type":"score","score":1}']);
  });

  it('shows the status and reason of a failed record, but no reason when acted', () => {
    const failed = view([
      record({ outcome: { status: 'failed', reason: 'timeout' } }),
    ]);
    expect(
      failed.querySelector('.tp-debug__decision-outcome')?.textContent
    ).toBe('failed · timeout');
    cleanup();
    const acted = view([
      record({ outcome: { status: 'acted', reason: 'hidden' } }),
    ]);
    expect(
      acted.querySelector('.tp-debug__decision-outcome')?.textContent
    ).toBe('acted');
  });

  it('lists records newest first without mutating the input', () => {
    const list = [
      record({ id: 'a', name: 'first' }),
      record({ id: 'b', name: 'second' }),
    ];
    const el = view(list);
    const names = Array.from(
      el.querySelectorAll('.tp-debug__decision-name')
    ).map((n) => n.textContent?.trim());
    expect(names).toEqual(['second', 'first']);
    expect(list.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('tolerates an unknown answer type by showing its JSON', () => {
    const el = view([
      record({ answers: { q: { type: 'ranking', order: ['a'] } as never } }),
    ]);
    expect(answerLines(el)).toEqual(['q {"type":"ranking","order":["a"]}']);
  });

  it('tolerates a choice answer with no probabilities by showing its JSON', () => {
    const el = view([
      record({ answers: { q: { type: 'choice', choice: 'x' } as never } }),
    ]);
    expect(answerLines(el)).toEqual(['q {"type":"choice","choice":"x"}']);
  });

  it('tolerates a null answer for one id', () => {
    const el = view([
      record({
        answers: { q: null as never, r: { type: 'yesNo', probability: 0.5 } },
      }),
    ]);
    expect(answerLines(el)).toEqual(['q null', 'r 50%']);
    expect(
      el.querySelector('.tp-debug__decision-name')?.textContent
    ).not.toContain('null');
  });

  it('tolerates an outcome with no selected', () => {
    const el = view([record({ outcome: { status: 'suggested' } })]);
    expect(
      el.querySelector('.tp-debug__decision-outcome')?.textContent?.trim()
    ).toBe('suggested');
  });

  it('tolerates missing model and latency, showing only the time', () => {
    const el = view([record({ at: 'not a date' })]);
    expect(
      el.querySelector('.tp-debug__decision-meta')?.textContent?.trim()
    ).toBe('not a date');
    expect(el.textContent).not.toContain(' ms');
    cleanup();
    const nan = view([record({ latencyMs: NaN, model: 'm' })]);
    expect(nan.querySelector('.tp-debug__decision-meta')?.textContent).toBe(
      'm · 2026-12-20T10:00:00.000Z'
    );
  });

  it('shows a dash for a non-finite probability', () => {
    const el = view([
      record({
        answers: {
          a: { type: 'yesNo', probability: NaN },
          b: {
            type: 'choice',
            choice: 'x',
            probabilities: { x: Infinity, y: 0.5 },
          },
        },
      }),
    ]);
    expect(answerLines(el)).toEqual(['a —', 'b x · x — · y 50%']);
  });

  it('shows version 0', () => {
    expect(
      view([record({ version: '0' })]).querySelector(
        '.tp-debug__decision-name'
      )?.textContent
    ).toBe('route v0');
  });
});

describe('ChatDebug decisions tab', () => {
  const base = {
    contextKey: 'owner',
    defaultOpen: true,
    current: { contextKey: 'owner', status: 'unknown' },
  } as const;
  const tabNames = (v: ReturnType<typeof render>) =>
    v.getAllByRole('tab').map((t) => t.textContent);

  it('has exactly State and Timeline without the prop', () => {
    const v = render(<ChatDebug {...base} />);
    expect(tabNames(v)).toEqual(['State', 'Timeline']);
  });

  it('adds Decisions last when the prop is an empty array, and renders the panel', () => {
    const v = render(<ChatDebug {...base} decisions={[]} />);
    expect(tabNames(v)).toEqual(['State', 'Timeline', 'Decisions']);
    fireEvent.click(v.getByRole('tab', { name: 'Decisions' }));
    const tab = v.getByRole('tab', { name: 'Decisions' });
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(v.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tab.id);
    expect(tab.getAttribute('aria-controls')).toBe(v.getByRole('tabpanel').id);
    expect(v.getByRole('tabpanel').textContent).toContain(
      'No model decisions recorded on this thread.'
    );
  });

  it('shows records as a list in the panel', () => {
    const v = render(
      <ChatDebug
        {...base}
        decisions={[record({ id: 'a', name: 'first' }), record({ id: 'b', name: 'second' })]}
      />
    );
    fireEvent.click(v.getByRole('tab', { name: 'Decisions' }));
    const items = v
      .getAllByRole('listitem')
      .filter((li) => li.classList.contains('tp-debug__decision'));
    expect(items.map((li) => li.querySelector('.tp-debug__decision-name')?.textContent)).toEqual(['second', 'first']);
  });

  it('cycles with arrow keys through three tabs and wraps at both ends', () => {
    const v = render(<ChatDebug {...base} decisions={[]} />);
    const state = v.getByRole('tab', { name: 'State' });
    state.focus();
    fireEvent.keyDown(state, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(v.getByRole('tab', { name: 'Timeline' }));
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(v.getByRole('tab', { name: 'Decisions' }));
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(state);
    fireEvent.keyDown(state, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(v.getByRole('tab', { name: 'Decisions' }));
    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' });
    expect(document.activeElement).toBe(state);
    fireEvent.keyDown(state, { key: 'End' });
    expect(document.activeElement).toBe(v.getByRole('tab', { name: 'Decisions' }));
    expect(v.getByRole('tab', { name: 'Decisions' }).tabIndex).toBe(0);
    expect(state.tabIndex).toBe(-1);
  });

  it('shows State for a persisted decisions tab without the prop and does not overwrite it', () => {
    const saved = JSON.stringify({ open: true, dock: 'right', tab: 'decisions' });
    localStorage.setItem('decisions-key', saved);
    const v = render(<ChatDebug {...base} storageKey="decisions-key" />);
    expect(tabNames(v)).toEqual(['State', 'Timeline']);
    expect(v.getByRole('tab', { name: 'State' }).getAttribute('aria-selected')).toBe('true');
    expect(localStorage.getItem('decisions-key')).toBe(saved);
    v.rerender(<ChatDebug {...base} storageKey="decisions-key" decisions={[]} />);
    expect(v.getByRole('tab', { name: 'Decisions' }).getAttribute('aria-selected')).toBe('true');
  });

  it('falls back to State when decisions goes away', () => {
    localStorage.setItem(
      'fallback-key',
      JSON.stringify({ open: true, dock: 'right', tab: 'decisions' })
    );
    const stored = localStorage.getItem('fallback-key');
    const v = render(
      <ChatDebug {...base} storageKey="fallback-key" decisions={[]} />
    );
    expect(
      v.getByRole('tab', { name: 'Decisions' }).getAttribute('aria-selected')
    ).toBe('true');
    v.rerender(<ChatDebug {...base} storageKey="fallback-key" />);
    expect(tabNames(v)).toEqual(['State', 'Timeline']);
    const state = v.getByRole('tab', { name: 'State' });
    expect(state.getAttribute('aria-selected')).toBe('true');
    const panel = v.getByRole('tabpanel');
    expect(panel.getAttribute('aria-labelledby')).toBe(state.id);
    expect(panel.textContent).toContain('Current state');
    expect(panel.textContent).not.toContain('Model decisions');
    expect(localStorage.getItem('fallback-key')).toBe(stored);
  });

  it('moves from the tab that received the key, not the selected one', () => {
    const v = render(<ChatDebug {...base} decisions={[]} />);
    const timeline = v.getByRole('tab', { name: 'Timeline' });
    expect(timeline.getAttribute('aria-selected')).toBe('false');
    timeline.focus();
    fireEvent.keyDown(timeline, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(
      v.getByRole('tab', { name: 'Decisions' })
    );
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' });
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(v.getByRole('tab', { name: 'State' }));
  });
});
