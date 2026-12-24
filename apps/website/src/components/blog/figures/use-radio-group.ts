'use client';
import { useRef, useState, type KeyboardEvent } from 'react';

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * A radio group with one tab stop: arrows move the choice and the focus
 * together and wrap at the ends, Home and End jump to them. `initial` is the
 * choice the figure renders first, which is also what it shows without
 * JavaScript.
 */
export function useRadioGroup(count: number, onChange?: (index: number) => void, initial = 0) {
  const [selected, setSelected] = useState(initial);
  const radios = useRef<(HTMLElement | null)[]>([]);

  const select = (index: number, focus = false) => {
    const next = (index + count) % count;
    setSelected(next);
    onChange?.(next);
    if (focus) radios.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key in STEP) select(selected + STEP[event.key], true);
    else if (event.key === 'Home') select(0, true);
    else if (event.key === 'End') select(count - 1, true);
    else return;
    event.preventDefault();
  };

  const radioProps = (index: number) => ({
    ref: (node: HTMLElement | null) => {
      radios.current[index] = node;
    },
    role: 'radio' as const,
    'aria-checked': index === selected,
    tabIndex: index === selected ? 0 : -1,
    onClick: () => select(index),
    onKeyDown,
  });

  return { selected, select, radioProps };
}
