// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SignalSourcesFigure } from './SignalSourcesFigure';

describe('SignalSourcesFigure', () => {
  it('names a file and a check for every signal', () => {
    render(<SignalSourcesFigure />);
    const cards = screen.getAllByRole('listitem');
    expect(
      cards.map(
        (card) => card.querySelector('.blog-hvtrust-source-signal')?.textContent
      )
    ).toEqual([
      'OpenSSF Scorecard',
      'npm provenance',
      'Release provenance',
      'Signed commits',
      'Security policy',
      'MIT license',
    ]);
    for (const card of cards) {
      expect(
        card.querySelector('.blog-hvtrust-source-file code')?.textContent
      ).toBeTruthy();
      expect(card.querySelector('a')?.getAttribute('href')).toMatch(
        /^https:\/\//
      );
    }
  });

  it('states its point in the caption', () => {
    render(<SignalSourcesFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 2. Every signal behind the grade starts in a file you can read, and each one has a check you can run without asking us.'
    );
  });
});
