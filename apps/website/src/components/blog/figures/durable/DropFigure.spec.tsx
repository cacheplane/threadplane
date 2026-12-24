// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DropFigure } from './DropFigure';
import { durableScenario } from './scenario';

const server = () => within(screen.getByRole('region', { name: 'Server' }));
const lines = () => server().getAllByRole('listitem').map((li) => li.textContent);
const runs = () => document.querySelector('.blog-drop-runs')?.textContent;
const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));

describe('DropFigure', () => {
  it('starts mid-run with the check the session offers, in the server render', () => {
    const html = renderToString(<DropFigure />);
    expect(html).toContain('The connection dropped. The request may still have completed on the server.');
    expect(html).toContain('Check status');
    expect(html).not.toContain('Suggestion 2: Cannon Beach.');
  });

  it('settles mid-run with a check and no second run', () => {
    render(<DropFigure />);
    expect(runs()).toBe('Runs for this question: 1');
    fireEvent.click(screen.getByRole('button', { name: 'Check status' }));
    const answer = screen.getByText('Suggestion 2: Cannon Beach.');
    expect(document.activeElement).toBe(answer);
    expect(lines()).toEqual(['Run started', 'Run status: running', 'Run status: success', 'Read the thread: answer saved']);
    expect(runs()).toBe('Runs for this question: 1');
  });

  it('retries a request that never arrived, once, after reading the thread', () => {
    render(<DropFigure />);
    pick('Before it arrived');
    expect(screen.getByText("Can't reach the server. Check your connection and try again.")).toBeTruthy();
    expect(runs()).toBe('Runs for this question: 0');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(lines().at(-1)).toBe('Run → Suggestion 2: Cannon Beach.');
    expect(runs()).toBe('Runs for this question: 1');
  });

  it('shows a saved answer with nothing to press', () => {
    render(<DropFigure />);
    pick('After it saved');
    expect(screen.getByText('Suggestion 2: Cannon Beach.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Retry|Check status/ })).toBeNull();
  });

  it('counts a retry after a failed run as a second run', () => {
    render(<DropFigure />);
    pick('Run failed');
    expect(screen.getByText('The LangGraph run did not complete successfully.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(runs()).toBe('Runs for this question: 2');
  });

  it('starts a case over when you switch away and back', () => {
    render(<DropFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Check status' }));
    pick('Run failed');
    pick('Mid-run');
    expect(screen.getByRole('button', { name: 'Check status' })).toBeTruthy();
  });

  it('announces each result once', () => {
    render(<DropFigure />);
    // One hidden status says what the picked case shows, error copy included;
    // the answer is announced by taking focus, so it sits outside the status.
    expect([...document.querySelectorAll('[aria-live], [role="status"]')].map((el) => el.className)).toEqual([
      'blog-visually-hidden',
    ]);
    pick('Run failed');
    expect(screen.getByRole('status').textContent).toBe(
      'The server reported that the run failed. The screen says: The LangGraph run did not complete successfully.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.getByRole('status').contains(document.activeElement)).toBe(false);
    expect(document.activeElement?.textContent).toBe('Suggestion 2: Cannon Beach.');
  });

  it('announces the copy each case puts on the screen', () => {
    for (const item of durableScenario.cases) {
      expect(item.announce.startsWith(item.summary + ' ')).toBe(true);
      if (item.error) {
        expect(item.announce).toContain(item.error.message);
        if (item.error.detail) expect(item.announce).toContain(item.error.detail);
      } else {
        expect(item.announce).toContain(durableScenario.answer);
      }
    }
  });

  it('states its point in the caption', () => {
    render(<DropFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. Pick where the connection dropped. The session offers to send the question again only when it can show the first try didn’t land.',
    );
  });
});
