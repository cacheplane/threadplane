// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StepperControls, useStepper } from './Stepper';

const STEPS = ['First', 'Second', 'Third'];

function Steps() {
  const stepper = useStepper(STEPS.length, 100);
  return (
    <StepperControls
      stepper={stepper}
      nextLabel="Next step"
      announce={STEPS[stepper.step]}
    />
  );
}

const status = () => screen.getByRole('status').textContent;

function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('useStepper', () => {
  it('opens on the last step', () => {
    render(<Steps />);
    expect(status()).toBe('Third');
    expect(screen.getByRole('button', { name: 'Next step' })).toHaveProperty(
      'disabled',
      true
    );
  });

  it('plays from the first step and announces only where it stops', () => {
    mockReducedMotion(false);
    vi.useFakeTimers();
    render(<Steps />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(status()).toBe('');
    act(() => vi.advanceTimersByTime(200));
    expect(status()).toBe('Third');
  });

  it('under reduced motion, each Play press shows the next step, wrapping at the end', () => {
    mockReducedMotion(true);
    render(<Steps />);
    const play = screen.getByRole('button', { name: 'Play' });
    fireEvent.click(play);
    expect(status()).toBe('First');
    fireEvent.click(play);
    expect(status()).toBe('Second');
    fireEvent.click(play);
    fireEvent.click(play);
    expect(status()).toBe('First');
    expect(play.getAttribute('aria-pressed')).toBe('false');
  });
});
