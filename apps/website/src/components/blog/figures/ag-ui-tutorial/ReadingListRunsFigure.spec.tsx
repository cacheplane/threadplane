// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ReadingListRunsFigure } from './ReadingListRunsFigure';

const runs = () =>
  within(screen.getByRole('region', { name: 'Runs' })).getAllByRole('listitem');
const saved = () =>
  screen.getByText('Saved links').nextElementSibling?.textContent;

describe('ReadingListRunsFigure', () => {
  it('opens on the question, four runs in, with one saved link', () => {
    render(<ReadingListRunsFigure />);
    expect(runs()).toHaveLength(4);
    expect(saved()).toBe('1');
    expect(screen.getByRole('button', { name: 'Clear' })).toBeTruthy();
    expect(screen.getByText('Signals')).toBeTruthy();
    for (const run of runs())
      expect(run.textContent).toContain(
        'tools: add_link, link_card, confirm_clear'
      );
  });

  it('clearing sends a fifth run with the answer and empties the store', () => {
    render(<ReadingListRunsFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(runs()).toHaveLength(5);
    expect(runs()[4].textContent).toContain(
      'confirm_clear result {"cleared":true,"removed":1}'
    );
    expect(saved()).toBe('0');
    expect(screen.getByText('Approved: Clear the reading list')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  it('keeping the list sends the other answer', () => {
    render(<ReadingListRunsFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Keep them' }));
    expect(runs()[4].textContent).toContain(
      'confirm_clear result {"cleared":false,"removed":0}'
    );
    expect(saved()).toBe('1');
    expect(screen.getByText('Declined: Clear the reading list')).toBeTruthy();
  });

  it('moves focus to the answer once the buttons are gone', () => {
    render(<ReadingListRunsFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(document.activeElement?.textContent).toContain(
      'Approved: Clear the reading list'
    );
  });

  it('replay starts over from the first message', () => {
    render(<ReadingListRunsFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replay' }));
    expect(runs()).toHaveLength(1);
    expect(saved()).toBe('0');
    expect(screen.queryByText('Approved: Clear the reading list')).toBeNull();
  });

  it('states its point in the caption', () => {
    render(<ReadingListRunsFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. Every browser tool call ends a run, and its result starts the next one. Each POST carries the same three tools, and none of them runs on the server.'
    );
  });
});
