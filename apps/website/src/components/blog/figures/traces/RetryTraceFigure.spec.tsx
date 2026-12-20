// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RetryTraceFigure } from './RetryTraceFigure';

describe('RetryTraceFigure', () => {
  it('pins both access-log lines to the retry trace', () => {
    render(<RetryTraceFigure />);
    expect(screen.getByRole('figure').getAttribute('data-width')).toBe('wide');
    expect([...document.querySelectorAll('.blog-trace-pin code')].map((line) => line.textContent)).toEqual([
      '15:04:00.600  GET /flights?to=PDX&after=18:00',
      '15:04:06.100  GET /flights?to=PDX&after=18:00',
    ]);
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
    expect(screen.getByText('Figure 2.')).toBeTruthy();
  });
});
