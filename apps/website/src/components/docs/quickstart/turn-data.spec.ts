import { createFakeAgentSession } from '@threadplane/core/testing';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  DELAY_MS,
  QUESTION,
  REPLY,
  tokensForReply,
} from '../../../lib/quickstart-example';
import { TurnReplay } from './TurnReplay';
import { turn } from './turn-data';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('matches the SDK on submit, every append and the settled turn', async () => {
  const chunks = tokensForReply(REPLY);
  expect(chunks).toEqual(['Let’s', ' start', ' at', ' Powell’s', ' Books.']);
  const { session } = createFakeAgentSession({
    onSubmit(_, fake) {
      const stream = fake.stream();
      for (const token of chunks) stream.append(token);
      stream.complete();
    },
  });
  const snapshots: unknown[] = [];
  const unsubscribe = session.subscribe(() => {
    const { status, messages } = session.getSnapshot();
    const reply = messages[1];
    // Skip stream creation before the first word and the delivery change
    // immediately before the session settles.
    if (
      reply &&
      (!reply.content ||
        (reply.delivery.phase === 'complete' && status === 'running'))
    )
      return;
    snapshots.push({
      status,
      count: messages.length,
      id: reply?.id ?? null,
      text: reply?.content ?? '',
    });
  });
  try {
    await session.submit(QUESTION);
    expect(snapshots).toEqual(turn);
    expect(session.getSnapshot().messages[0].content).toBe(QUESTION);
  } finally {
    unsubscribe();
    session.dispose();
  }
});

it.each(['angular', 'react'] as const)(
  'renders the %s replay midstream and advances one piece at a time',
  (framework) => {
    const view = createElement(TurnReplay, { framework });
    const html = renderToStaticMarkup(view);
    expect(html).toContain('Let’s start at');
    expect(html).toContain(
      framework === 'angular' ? 'agent.status()' : 'useAgent().status'
    );
    vi.useFakeTimers();
    const { container, getByRole } = render(view);
    const click = (name: string) =>
      fireEvent.click(getByRole('button', { name }));
    const reply = container.querySelector('.qs-turn-reply');
    click('Replay');
    expect(reply?.textContent).toBe('');
    for (const snapshot of turn.slice(1)) {
      act(() => vi.advanceTimersByTime(DELAY_MS));
      expect(reply?.textContent).toBe(snapshot.text);
      expect(container.querySelector('[data-status]')?.textContent).toBe(
        snapshot.status
      );
    }
    click('Previous step');
    expect(getByRole('status').textContent).toContain('still running');
    click('Next step');
    expect(getByRole('status').textContent).toContain('idle again');
  }
);
