// @vitest-environment jsdom
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ChatReplay, type ReplayTurn } from './ChatReplay';

const turns: ReplayTurn[] = [
  { id: 'a', role: 'user', text: 'Find a flight to Portland after 6 pm.' },
  { id: 'b', role: 'assistant', text: 'Which Portland do you mean?' },
  { id: 'c', role: 'user', text: 'Portland, Maine (PWM).' },
];

describe('ChatReplay', () => {
  it('renders the turns it is told to show on the server', () => {
    const html = renderToString(<ChatReplay label="Friday" turns={turns} shown={2} />);
    expect(html).toContain('Find a flight to Portland after 6 pm.');
    expect(html).toContain('Which Portland do you mean?');
    expect(html).not.toContain('Portland, Maine (PWM).');
  });

  it('names the conversation and its speakers', () => {
    render(<ChatReplay label="Friday" turns={turns} shown={3} />);
    const chat = screen.getByRole('group', { name: 'Friday' });
    expect(chat.querySelectorAll('[data-role="user"] .blog-chat-speaker')[0].textContent).toBe('Me');
    expect(chat.querySelector('[data-role="assistant"] .blog-chat-speaker')?.textContent).toBe('Assistant');
  });

  it('draws an event between turns without a speaker', () => {
    render(
      <ChatReplay
        label="Friday"
        turns={[turns[0], { id: 'w', role: 'event', text: 'Spinner for 8 seconds' }, turns[1]]}
      />,
    );
    const event = screen.getByText('Spinner for 8 seconds').closest('li');
    expect(event?.getAttribute('data-role')).toBe('event');
    expect(event?.querySelector('.blog-chat-speaker')).toBeNull();
    expect(event?.hasAttribute('data-busy')).toBe(false);
  });

  it('marks an event that is still waiting as busy', () => {
    render(<ChatReplay label="Friday" turns={[{ id: 'w', role: 'event', text: 'Waiting', busy: true }]} />);
    expect(screen.getByText('Waiting').closest('li')?.hasAttribute('data-busy')).toBe(true);
  });

  it('calls onSelect with the id of the decision button pressed', () => {
    const onSelect = vi.fn();
    render(
      <ChatReplay
        label="Friday"
        turns={turns}
        shown={2}
        decision={{
          title: 'Which Portland?',
          actions: [
            { id: 'PWM', label: 'Portland, Maine (PWM)' },
            { id: 'PDX', label: 'Portland, Oregon (PDX)' },
          ],
          onSelect,
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Portland, Oregon (PDX)' }));
    expect(onSelect).toHaveBeenCalledWith('PDX');
  });

  it('shows the status line and what comes after', () => {
    render(<ChatReplay label="Friday" turns={turns} shown={1} status="Spinner · 8 s" after={<p>Itinerary</p>} />);
    expect(screen.getByText('Spinner · 8 s')).toBeTruthy();
    expect(screen.getByText('Itinerary')).toBeTruthy();
  });

  it('keeps focus in the chat when a choice replaces the buttons', () => {
    function Picker() {
      const [step, setStep] = useState(0);
      return (
        <ChatReplay
          label="Friday"
          turns={turns}
          shown={2}
          decision={
            step === 0
              ? { title: 'Which?', actions: [{ id: 'a', label: 'First' }], onSelect: () => setStep(1) }
              : step === 1
                ? {
                    title: 'Then',
                    actions: [
                      { id: 'gone', label: 'Done', disabled: true },
                      { id: 'next', label: 'Next' },
                    ],
                    onSelect: () => setStep(2),
                  }
                : null
          }
          after={step === 2 ? <p>All set</p> : null}
        />
      );
    }
    render(<Picker />);
    fireEvent.click(screen.getByRole('button', { name: 'First' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const after = screen.getByText('All set').closest('.blog-chat-after');
    expect(document.activeElement).toBe(after);
    expect(after?.hasAttribute('aria-live')).toBe(false);
  });

  /** Live regions that would read the focused element a second time. */
  const liveAround = (el: Element | null) => el?.closest('[aria-live]:not([aria-live="off"])') ?? null;

  it('never focuses a result inside a live region after a decision', () => {
    function Approve({ to }: { to: 'after' | 'log' }) {
      const [approved, setApproved] = useState(false);
      const shownTurns: ReplayTurn[] =
        approved && to === 'log' ? [...turns, { id: 'sent', role: 'event', text: 'Approval sent' }] : turns;
      return (
        <ChatReplay
          label="Friday"
          turns={shownTurns}
          decision={
            approved
              ? null
              : { title: 'Book it?', actions: [{ id: 'ok', label: 'Approve' }], onSelect: () => setApproved(true) }
          }
          after={approved && to === 'after' ? <p>Itinerary</p> : null}
        />
      );
    }
    for (const to of ['after', 'log'] as const) {
      const { unmount } = render(<Approve to={to} />);
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
      const focused = document.activeElement;
      expect(focused).not.toBe(document.body);
      expect(liveAround(focused)).toBeNull();
      if (to === 'after') {
        // Focus reads the result, and nothing else does.
        expect(focused?.textContent).toBe('Itinerary');
        expect(liveAround(screen.getByText('Itinerary'))).toBeNull();
      } else {
        // The log's live region reads the result; focus stays outside the log.
        expect(focused).toBe(screen.getByRole('group', { name: 'Friday' }));
        expect(liveAround(screen.getByText('Approval sent'))).not.toBeNull();
        expect(focused?.closest('.blog-chat-log')).toBeNull();
      }
      unmount();
    }
  });

  it('keeps the log live for playback, while focus stays on the figure’s controls', () => {
    const { rerender } = render(<ChatReplay label="Friday" turns={turns} shown={1} />);
    rerender(<ChatReplay label="Friday" turns={turns} shown={2} />);
    expect(liveAround(screen.getByText('Which Portland do you mean?'))?.getAttribute('aria-live')).toBe('polite');
  });

  it('groups the decision card without adding a page landmark', () => {
    render(
      <ChatReplay
        label="Friday"
        turns={turns}
        shown={2}
        decision={{ title: 'Book it?', actions: [{ id: 'ok', label: 'Approve' }], onSelect: () => undefined }}
      />,
    );
    expect(screen.queryAllByRole('region')).toHaveLength(0);
    expect(within(screen.getByRole('group', { name: 'Book it?' })).getByRole('button', { name: 'Approve' })).toBeTruthy();
  });
});
