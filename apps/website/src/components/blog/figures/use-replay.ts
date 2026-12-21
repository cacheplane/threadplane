'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from './motion';

/**
 * Replays a conversation one turn at a time, but only when asked.
 *
 * Starts with every turn shown, so the server render and a reader without
 * JavaScript see the whole exchange. `replay()` starts over from the first
 * turn; pressing it again restarts cleanly. Under reduced motion it shows
 * everything at once.
 */
export function useReplay(count: number, stepMs = 700) {
  const [shown, setShown] = useState(count);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stop = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  useEffect(() => stop, [stop]);

  const replay = useCallback(() => {
    stop();
    if (prefersReducedMotion() || count <= 1) {
      setShown(count);
      setPlaying(false);
      return;
    }
    setShown(1);
    setPlaying(true);
    const step = (next: number) => {
      timer.current = setTimeout(() => {
        setShown(next);
        if (next < count) step(next + 1);
        else {
          timer.current = undefined;
          setPlaying(false);
        }
      }, stepMs);
    };
    step(2);
  }, [count, stepMs, stop]);

  return { shown, playing, replay, done: shown >= count && !playing };
}
