// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TwoScreensFigure } from './TwoScreensFigure';

const app = (name: 'Angular app' | 'React app') => within(screen.getByRole('region', { name }));
const messages = (name: 'Angular app' | 'React app') =>
  [...screen.getByRole('region', { name }).querySelectorAll('.blog-screens-log li')].map((li) => li.textContent);
const server = () => within(screen.getByRole('list', { name: 'Server' })).getAllByRole('listitem').map((li) => li.textContent);

describe('TwoScreensFigure', () => {
  it('starts with Angular’s first answer on thread 1, in the server render', () => {
    const html = renderToString(<TwoScreensFigure />);
    expect(html).toContain('Suggestion 1: Powell&#x27;s Books.');
    expect(html).toContain('Can we spend Sunday at the coast?');
    expect(html).toContain('No messages yet');
  });

  it('gets the second suggestion when React opens thread 1', () => {
    render(<TwoScreensFigure />);
    fireEvent.click(app('React app').getByRole('button', { name: 'Send' }));
    expect(messages('React app')).toEqual([
      'Plan a weekend in Portland.',
      "Suggestion 1: Powell's Books.",
      'Can we spend Sunday at the coast?',
      'Suggestion 2: Cannon Beach.',
    ]);
    expect(document.activeElement?.textContent).toBe('Suggestion 2: Cannon Beach.');
    expect(server().at(-1)).toBe('React · thread 1 · question 2 → Suggestion 2: Cannon Beach.');
  });

  it('gets the first suggestion again for the same words on a new thread', () => {
    render(<TwoScreensFigure />);
    fireEvent.keyDown(app('React app').getByRole('radio', { name: 'Thread 1' }), { key: 'ArrowRight' });
    expect(app('React app').getByText('thread 2')).toBeTruthy();
    fireEvent.click(app('React app').getByRole('button', { name: 'Send' }));
    expect(messages('React app')).toEqual(['Can we spend Sunday at the coast?', "Suggestion 1: Powell's Books."]);
    expect(server().at(-1)).toBe("React · thread 2 · question 1 → Suggestion 1: Powell's Books.");
  });

  it('shows Angular React’s turn only after it reads the shared thread again', () => {
    render(<TwoScreensFigure />);
    fireEvent.click(app('React app').getByRole('button', { name: 'Send' }));
    expect(messages('Angular app')).toHaveLength(2);
    fireEvent.click(app('Angular app').getByRole('button', { name: 'Load thread 1 again' }));
    expect(messages('Angular app')).toHaveLength(4);
    expect(server().at(-1)).toBe('Angular · read thread 1 → 4 messages');
    expect(document.activeElement?.textContent).toBe('Suggestion 2: Cannon Beach.');
  });

  it('leaves thread 1 alone when React asked elsewhere', () => {
    render(<TwoScreensFigure />);
    fireEvent.click(app('React app').getByRole('radio', { name: 'A new thread' }));
    fireEvent.click(app('React app').getByRole('button', { name: 'Send' }));
    fireEvent.click(app('Angular app').getByRole('button', { name: 'Load thread 1 again' }));
    expect(messages('Angular app')).toHaveLength(2);
    expect(server().at(-1)).toBe('Angular · read thread 1 → 2 messages');
  });

  it('resets to the opening state and says so, since focus stays on Reset', () => {
    render(<TwoScreensFigure />);
    const status = () => screen.getByRole('status').textContent;
    expect(status()).toBe('');
    fireEvent.click(app('React app').getByRole('button', { name: 'Send' }));
    // Sending is announced by focus on the answer, not by the status.
    expect(status()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(messages('React app')).toEqual([]);
    expect(server()).toEqual(["Angular · thread 1 · question 1 → Suggestion 1: Powell's Books."]);
    expect(status()).toBe("Reset. Angular has asked its first question on thread 1, and React hasn't sent anything.");
    fireEvent.click(app('Angular app').getByRole('button', { name: 'Load thread 1 again' }));
    expect(status()).toBe('');
  });

  it('states its point in the caption', () => {
    render(<TwoScreensFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. Same words, same backend, different answers. What React gets back depends on the thread it opens, not on the framework.',
    );
  });
});
