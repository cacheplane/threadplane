// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { OwnershipFigure } from './OwnershipFigure';

const active = () =>
  [...document.querySelectorAll('.blog-own-layer[data-active] .blog-own-layer-name')].map((el) => el.textContent);
const fact = (term: string) =>
  [...document.querySelectorAll('.blog-own-facts > div')]
    .find((row) => row.querySelector('dt')?.textContent === term)
    ?.querySelector('dd')?.textContent;

describe('OwnershipFigure', () => {
  it('starts on the answers in the server render', () => {
    const html = renderToString(<OwnershipFigure />);
    expect(html).toContain('Suggestion 1: Powell&#x27;s Books.');
    expect(html).toContain('Read back by load()');
  });

  it('shows which layers keep the answers', () => {
    render(<OwnershipFigure />);
    expect(screen.getByRole('radio', { name: 'Answers' }).getAttribute('aria-checked')).toBe('true');
    expect(active()).toEqual(['Agent backend', 'Session']);
    expect(fact('In the snapshot')).toBe('messages');
  });

  it('moves between pieces with the arrow keys', () => {
    render(<OwnershipFigure />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Answers' }), { key: 'ArrowLeft' });
    const thread = screen.getByRole('radio', { name: 'Thread ID' });
    expect(thread.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(thread);
    expect(active()).toEqual(['Agent backend', 'Your app']);
    expect(fact('In the snapshot')).toBe('Not in it');
  });

  it('keeps the draft in the app only, and says a reload loses it', () => {
    render(<OwnershipFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Your draft' }));
    expect(active()).toEqual(['Your app']);
    expect(fact('After a reload')).toBe('Gone, unless your app saves it.');
  });

  it('announces the facts politely while focus stays on the radio', () => {
    render(<OwnershipFigure />);
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(document.querySelector('.blog-own-facts')?.getAttribute('aria-live')).toBe('polite');
    // Read whole, so a switch never announces a bare fragment like "messages".
    expect(document.querySelector('.blog-own-facts')?.getAttribute('aria-atomic')).toBe('true');
    expect(within(screen.getByRole('radiogroup', { name: 'Pieces of the trip screen' })).getAllByRole('radio')).toHaveLength(5);
  });

  it('states its point in the caption', () => {
    render(<OwnershipFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. Pick a piece of the trip screen. Where it lives decides what a reload leaves you with.',
    );
  });
});
