// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { CleanupReplayFigure } from './CleanupReplayFigure';
import { PauseCodeFigure } from './PauseCodeFigure';
import { ThreeQuestionsFigure } from './ThreeQuestionsFigure';
import { askScenario as s } from './scenario';

describe('ThreeQuestionsFigure', () => {
  it('opens on the delete, which asks first', () => {
    const { container } = render(<ThreeQuestionsFigure />);
    expect(screen.getByRole('radio', { name: 'Delete the three it found' }).getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('.blog-questions-outcome')?.textContent).toBe('Asks first');
    expect(container.querySelector('[data-fires]')?.textContent).toContain('Can it be undone?');
    expect(container.querySelector('.blog-questions-returns code')?.textContent).toBe(s.reason);
  });

  it('shows each case’s question, outcome and return', () => {
    const { container } = render(<ThreeQuestionsFigure />);
    for (const item of s.questionCases) {
      fireEvent.click(screen.getByRole('radio', { name: item.label }));
      expect(container.querySelector('.blog-questions-outcome')?.textContent).toBe(item.outcome);
      expect(container.querySelector('.blog-questions-call code')?.textContent).toBe(item.call);
      expect(container.querySelector('.blog-questions-returns code')?.textContent).toBe(item.returns);
      const fired = container.querySelectorAll('[data-fires]');
      expect(fired).toHaveLength(item.fires ? 1 : 0);
    }
  });

  it('moves with the arrow keys', () => {
    render(<ThreeQuestionsFigure />);
    const start = screen.getByRole('radio', { name: 'Delete the three it found' });
    fireEvent.keyDown(start, { key: 'ArrowRight' });
    const next = screen.getByRole('radio', { name: 'Delete a held backup' });
    expect(next.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(next);
  });
});

describe('CleanupReplayFigure', () => {
  const chat = () => within(screen.getByRole('group', { name: 'The backup cleanup' }));

  it('pauses with the real reason and two answers', () => {
    render(<CleanupReplayFigure />);
    expect(chat().getByText(s.prompt)).toBeTruthy();
    expect(chat().getByText(s.reason)).toBeTruthy();
    expect(chat().getByRole('button', { name: 'Accept' })).toBeTruthy();
    expect(chat().getByRole('button', { name: 'Ignore' })).toBeTruthy();
  });

  it('Accept finishes the delete and shows the recorded reply', () => {
    render(<CleanupReplayFigure />);
    fireEvent.click(chat().getByRole('button', { name: 'Accept' }));
    expect(chat().getByText(s.answers.accept.result)).toBeTruthy();
    expect(chat().getByText(s.answers.accept.reply)).toBeTruthy();
    expect(document.activeElement).toBe(chat().getByRole('button', { name: 'Start over' }));
  });

  it('Ignore deletes nothing and starts over', () => {
    render(<CleanupReplayFigure />);
    fireEvent.click(chat().getByRole('button', { name: 'Ignore' }));
    expect(chat().getByText(s.answers.ignore.result)).toBeTruthy();
    expect(chat().queryByText(s.answers.accept.reply)).toBeNull();
    fireEvent.click(chat().getByRole('button', { name: 'Start over' }));
    expect(chat().getByRole('button', { name: 'Accept' })).toBeTruthy();
  });
});

describe('PauseCodeFigure', () => {
  const fences = s.pauseCases.map((item) => <pre key={item.id}>{item.label}</pre>);

  it('shows one fence at a time and lights its lines', () => {
    const { container } = render(<PauseCodeFigure>{fences}</PauseCodeFigure>);
    const shown = () => [...container.querySelectorAll('.blog-pause-fence:not([hidden])')].map((el) => el.textContent);
    expect(shown()).toEqual(['LangGraph']);
    expect(container.querySelectorAll('.blog-pause-fence')).toHaveLength(6);
    fireEvent.click(screen.getByRole('radio', { name: 'Mastra' }));
    expect(shown()).toEqual(['Mastra']);
    expect(container.querySelectorAll('.blog-code-hl')).toHaveLength(5);
    expect(screen.getByRole('link', { name: 'Our campsite example' }).getAttribute('href')).toMatch(/ag-ui-mastra\/agents\.mjs$/);
  });

  it('refuses the wrong number of fences', () => {
    expect(() => render(<PauseCodeFigure>{fences.slice(1)}</PauseCodeFigure>)).toThrow(/one code fence per framework/);
  });
});
