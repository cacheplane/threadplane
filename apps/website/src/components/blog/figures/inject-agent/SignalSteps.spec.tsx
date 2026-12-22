// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AgentTurnFigure, ThreadSwitchFigure } from './SignalSteps';

const row = (name: string) =>
  [...document.querySelectorAll('.blog-signals-row')].find(
    (el) => el.querySelector('dt')?.textContent === name
  ) as HTMLElement;

describe('AgentTurnFigure', () => {
  it('opens on the pause', () => {
    render(<AgentTurnFigure />);
    const checked = screen
      .getAllByRole('radio')
      .find((r) => r.getAttribute('aria-checked') === 'true');
    expect(checked?.textContent).toContain('reserve pauses for a decision');
    expect(row('status()').textContent).toContain('"idle"');
    expect(row('interrupts()').textContent).toContain('"reason":"reserve"');
    expect(row('The promise').textContent).toContain(
      "submit() resolved 'paused'"
    );
    expect(row('interrupts()').hasAttribute('data-changed')).toBe(true);
    expect(row('toolCalls()').textContent).toContain('"status":"pending"');
    expect(row('toolCalls()').hasAttribute('data-changed')).toBe(true);
  });

  it('keeps the radiogroup free of list items', () => {
    render(<AgentTurnFigure />);
    const group = screen.getByRole('radiogroup');
    for (const item of group.querySelectorAll('li'))
      expect(item.getAttribute('role')).toBe('none');
  });

  it('steps through the turn with one tab stop and announces each step', () => {
    render(<AgentTurnFigure />);
    expect(
      screen.getAllByRole('radio').filter((r) => r.tabIndex === 0)
    ).toHaveLength(1);
    const status = screen.getByRole('status');
    fireEvent.click(screen.getByRole('radio', { name: /agent\.submit/ }));
    expect(row('status()').textContent).toContain('"running"');
    expect(row('messages()').textContent).toContain('Reserve Tuesday at 10:00');
    expect(status.textContent).toBe(
      'After submit: status is running and the message is in the list.'
    );
    const current = document.activeElement;
    fireEvent.keyDown(screen.getByRole('radio', { name: /agent\.submit/ }), {
      key: 'End',
    });
    expect(row('messages()').textContent).toContain('"content":"Done"');
    expect(document.activeElement).not.toBe(current);
  });

  it('states its point in the caption', () => {
    render(<AgentTurnFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. Pick a step and read what the agent’s signals hold. A paused run is idle, with its tool call pending, its interrupt listed and the submit promise settled.'
    );
  });
});

describe('ThreadSwitchFigure', () => {
  it('opens while the saved thread loads', () => {
    render(<ThreadSwitchFigure />);
    expect(row('isThreadLoading()').textContent).toBe('isThreadLoading()true');
    expect(row('sessionEpoch()').textContent).toBe('sessionEpoch()2');
    expect(row('threadId()').textContent).toContain('"thread-a"');
  });

  it('shows a new empty thread after switchThread(null)', () => {
    render(<ThreadSwitchFigure />);
    fireEvent.click(
      screen.getByRole('radio', { name: /switchThread\(null\)/ })
    );
    expect(row('threadId()').textContent).toBe('threadId()null');
    expect(row('messages()').textContent).toBe('messages()[]');
  });
});
