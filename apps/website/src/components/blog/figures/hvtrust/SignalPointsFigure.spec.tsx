// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SignalPointsFigure } from './SignalPointsFigure';

const lit = () =>
  Array.from(
    document.querySelectorAll(
      '.blog-hvtrust-part[data-on="true"] .blog-hvtrust-part-points'
    )
  ).map((el) => el.textContent);
const radio = (label: string) =>
  screen.getByRole('radio', { name: new RegExp(`^${label}`) });

describe('SignalPointsFigure', () => {
  it('starts on the Scorecard, lit in two dimensions', () => {
    render(<SignalPointsFigure />);
    expect(radio('OpenSSF Scorecard').getAttribute('aria-checked')).toBe(
      'true'
    );
    expect(lit()).toEqual(['9.6', '6.5']);
    expect(screen.getByRole('status').textContent).toBe(
      'OpenSSF Scorecard: 16.2 points, from Safety and Transparency.'
    );
  });

  it('lights each signal where it counts', () => {
    render(<SignalPointsFigure />);
    fireEvent.click(radio('npm provenance'));
    expect(lit()).toEqual(['7.5', '7.2']);
    fireEvent.click(radio('Signed commits'));
    expect(lit()).toEqual(['4.1']);
    fireEvent.click(radio('MIT license'));
    expect(lit()).toEqual(['8.5']);
  });

  it('shows each dimension against its weight, and the two it leaves out', () => {
    render(<SignalPointsFigure />);
    const scores = Array.from(
      document.querySelectorAll('.blog-hvtrust-dimension-score')
    ).map((el) => el.textContent);
    expect(scores).toEqual([
      '21.2 of 25',
      '18.0 of 18',
      '15.0 of 17',
      'Up to 20',
      'Up to 20',
    ]);
    expect(document.querySelector('.blog-hvtrust-total b')?.textContent).toBe(
      '54.3 of 60'
    );
  });

  it('names each part for screen readers', () => {
    render(<SignalPointsFigure />);
    const first = document.querySelector('.blog-hvtrust-part') as HTMLElement;
    expect(first.textContent).toBe('OpenSSF Scorecard9.6');
  });

  it('has one live region', () => {
    render(<SignalPointsFigure />);
    expect(
      document.querySelectorAll('[aria-live], [role="status"]')
    ).toHaveLength(1);
  });

  it('states its point in the caption', () => {
    render(<SignalPointsFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. The OpenSSF Scorecard and npm provenance each count in two dimensions. Stars count in none of the three.'
    );
  });
});
