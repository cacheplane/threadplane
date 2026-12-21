'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from './motion';

/**
 * Step-through state for a figure that walks a fixed sequence, such as the
 * events of one run. Opens on `initial`, the last step unless the figure
 * picks another, so the server render and a reader without JavaScript see a
 * step that makes the figure's point. `play()` walks it
 * from the start. Under reduced motion nothing moves on a timer: each press
 * of Play shows the next step, wrapping from the last step to the first, so
 * the press always changes the step and the status announces it.
 */
export function useStepper(count: number, stepMs = 450, initial = count - 1) {
  const last = count - 1;
  const [step, setStep] = useState(initial);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const startRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  // A button that disables itself at an end hands focus on after the render.
  const focusAfter = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    focusAfter.current?.focus();
    focusAfter.current = null;
  });
  useEffect(() => () => clearInterval(timer.current), []);

  const stop = () => {
    clearInterval(timer.current);
    timer.current = undefined;
    setPlaying(false);
  };

  const go = (to: number) => {
    stop();
    const next = Math.max(0, Math.min(last, to));
    setStep(next);
    if (next === last) focusAfter.current = startRef.current;
    if (next === 0) focusAfter.current = nextRef.current;
  };

  const play = () => {
    if (playing) return stop();
    if (prefersReducedMotion()) return setStep(step >= last ? 0 : step + 1);
    setStep(0);
    setPlaying(true);
    let at = 0;
    timer.current = setInterval(() => {
      at += 1;
      setStep(at);
      if (at >= last) stop();
    }, stepMs);
  };

  /** Jump without moving focus, for a figure that swaps its sequence. */
  const reset = (to = last) => {
    stop();
    setStep(to);
  };

  return { step, last, playing, go, play, reset, startRef, nextRef };
}

/**
 * Start over, Back, Next and Play for `useStepper`, with one status element
 * that announces each step once (and nothing while Play runs through them).
 */
export function StepperControls({
  stepper,
  nextLabel,
  announce,
}: {
  stepper: ReturnType<typeof useStepper>;
  nextLabel: string;
  announce: ReactNode;
}) {
  const { step, last, playing, go, play, startRef, nextRef } = stepper;
  return (
    <div className="blog-stepper">
      <button
        ref={startRef}
        type="button"
        data-mdx-chrome
        onClick={() => go(0)}
        disabled={step === 0 && !playing}
      >
        Start over
      </button>
      <button
        type="button"
        data-mdx-chrome
        onClick={() => go(step - 1)}
        disabled={step === 0}
      >
        Back
      </button>
      <button
        ref={nextRef}
        type="button"
        data-mdx-chrome
        onClick={() => go(step + 1)}
        disabled={step === last}
      >
        {nextLabel}
      </button>
      <button
        type="button"
        data-mdx-chrome
        aria-pressed={playing}
        onClick={play}
      >
        Play
      </button>
      <p className="blog-stepper-status" role="status">
        {playing ? null : announce}
      </p>
    </div>
  );
}
