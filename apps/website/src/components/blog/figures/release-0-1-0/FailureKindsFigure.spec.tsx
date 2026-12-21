// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FailureKindsFigure } from './FailureKindsFigure';

const field = (name: string) =>
  document.querySelector(`[data-field="${name}"]`)?.textContent;

describe('FailureKindsFigure', () => {
  it('starts on a dropped network', () => {
    render(<FailureKindsFigure />);
    expect(
      screen
        .getByRole('radio', { name: 'The network drops' })
        .getAttribute('aria-checked')
    ).toBe('true');
    expect(field('kind')).toBe('connection');
    expect(field('retryable')).toBe('true');
  });

  it('tells a 503 from a 404', () => {
    render(<FailureKindsFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'The server fails' }));
    expect([field('kind'), field('retryable')]).toEqual(['server', 'true']);
    fireEvent.click(
      screen.getByRole('radio', { name: 'The request is rejected' })
    );
    expect([field('kind'), field('retryable')]).toEqual(['server', 'false']);
    expect(field('message')).toBe('The request was rejected (HTTP 404).');
  });

  it('treats a stop as no error at all', () => {
    render(<FailureKindsFigure />);
    fireEvent.click(
      screen.getByRole('radio', { name: 'The person presses stop' })
    );
    expect(field('kind')).toBe('aborted');
    expect(field('ui')).toContain('error() stays undefined');
  });

  it('announces each result in one status region', () => {
    render(<FailureKindsFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'The session expires' }));
    expect(screen.getByRole('status').textContent).toContain('auth');
    expect(
      document.querySelectorAll('[aria-live], [role="status"]')
    ).toHaveLength(1);
  });

  it('states its point in the caption', () => {
    render(<FailureKindsFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 2. Every failure reaches your template as one of a few kinds, with a flag that says whether trying again could work.'
    );
  });
});
