import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CirclePause,
  CircleQuestionMark,
  CircleStop,
  Clock3,
  ReceiptText,
} from 'lucide-react';
import type { PreviewState } from './examples';

const icons = {
  complete: CircleCheck,
  done: CircleCheck,
  pending: Clock3,
  running: null,
  streaming: null,
  error: CircleAlert,
  waiting: CirclePause,
  stopped: CircleStop,
  unknown: CircleQuestionMark,
  receipt: ReceiptText,
};

function StateLabel({ state }: { state: PreviewState }) {
  const Icon = icons[state];
  return (
    <>
      <span className="state-mark" data-state={state} aria-hidden="true">
        {Icon && <Icon size={14} />}
      </span>
      {state[0].toUpperCase() + state.slice(1)}
    </>
  );
}

interface Props {
  states: readonly PreviewState[];
  state: PreviewState;
  onChange: (state: PreviewState) => void;
}

export function PreviewStateSwitcher({ states, state, onChange }: Props) {
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const id = useId();
  const inline =
    compact && states.length > 2
      ? states.filter((s, i) => i === 0 || s === 'running')
      : states.slice(0, 4);
  const overflow = states.filter((s) => !inline.includes(s));
  const active = overflow.includes(state);

  useLayoutEffect(() => {
    const frame = group.current?.closest('.preview-frame, section');
    if (!frame || states.length <= 2) return;
    const observer = new ResizeObserver(([entry]) => {
      const narrow = entry.contentRect.width < 495;
      if (narrow !== compact) {
        restoreFocus.current = !!group.current?.contains(
          document.activeElement
        );
        setOpen(false);
        setCompact(narrow);
      }
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [compact, states.length]);

  // Retry and Stop disappear as the fixture changes. Focus the newly
  // selected segment, including the trigger for an overflow state.
  const previous = useRef(state);
  useLayoutEffect(() => {
    if (previous.current === state && !restoreFocus.current) return;
    restoreFocus.current = false;
    previous.current = state;
    group.current
      ?.querySelector<HTMLButtonElement>(':scope > [aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  }, [state, compact]);

  useLayoutEffect(() => {
    if (!open) return;
    popover.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    popover.current?.querySelector('button')?.focus({ preventScroll: true });
    function dismiss(event: Event) {
      if (
        !(event.target instanceof Node) ||
        !group.current?.contains(event.target)
      )
        setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function option(value: PreviewState, inPopover = false) {
    return (
      <button
        type="button"
        key={value}
        aria-pressed={value === state}
        onClick={() => {
          if (inPopover) close();
          else setOpen(false);
          onChange(value);
        }}
      >
        <StateLabel state={value} />
        {inPopover && value === state && <Check size={16} aria-hidden="true" />}
      </button>
    );
  }

  return (
    <div
      ref={group}
      className="state-segments"
      role="group"
      aria-label="Preview state"
      onMouseDown={(event) => {
        // WebKit focuses the surrounding article on mouse down, which
        // dismisses the menu before the option receives its click.
        if (open && event.button === 0) event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
    >
      {inline.map((s) => option(s))}
      {overflow.length > 0 && (
        <button
          type="button"
          ref={trigger}
          aria-pressed={active}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
        >
          {active ? <StateLabel state={state} /> : 'More'}
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
      {open && (
        <div
          ref={popover}
          className="state-popover"
          role="group"
          aria-label="Choose a state"
          id={id}
        >
          {overflow.map((s) => option(s, true))}
        </div>
      )}
    </div>
  );
}
