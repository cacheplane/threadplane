'use client';

import {
  createElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactElement,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { Frame } from '../api.js';
import {
  watchOwn,
  type AnswerActions,
  type AnswerBindingOptions,
  type AnswerSnapshot,
  type AnswerSource,
} from '../binding.js';
import type { InteractivePart } from '../part-feed.js';
import type { AnswerSettings } from '../settings.js';
import { useAnswer, usePartAnswer } from '../react-hooks.js';
import {
  createAnswerView,
  type AnswerDomView,
  type AnswerInput,
  type RangeControl,
  type RangeMount,
} from './dom.js';
import { mergeLabels, type AnswerLabels } from './labels.js';
import { createSettingsReporter } from './settings-report.js';
import { installAnswerStyles } from './styles.js';

/** Controls an application replaces in the default renderer. */
export interface AnswerComponents {
  /**
   * Renders every range: a range input inside a view and a frame-level
   * slider. Its props are the control and nothing else.
   */
  readonly range?: ComponentType<RangeControl>;
}
export interface AnswerViewProps {
  readonly frame: Frame | null;
  /** `input` from `useAnswer` or `usePartAnswer`. */
  readonly input: AnswerInput;
  readonly components?: AnswerComponents;
  /** Keep the last values on screen and send nothing. */
  readonly disabled?: boolean;
}

/**
 * The default renderer for one frame. Markup is host-owned, every control is
 * named by its label, and focus stays on the same control across revisions.
 * Theme it with `--tp-answer-ink`, `--tp-answer-paper`, `--tp-answer-signal`,
 * `--tp-answer-muted` and `--tp-answer-tint`.
 */
export function AnswerView({
  frame,
  input,
  components,
  disabled = false,
}: AnswerViewProps): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<AnswerDomView | undefined>(undefined);
  const Range = components?.range;
  const custom = !!Range;
  // One portal per range item the shared renderer asked to have filled.
  const slots = useRef(new Map<HTMLElement, { id: number; control: RangeControl }>());
  const ids = useRef(0);
  const [, setVersion] = useState(0);
  const mountRange = useCallback(
    (slot: HTMLElement, control: RangeControl): RangeMount => {
      const entry = { id: ids.current++, control };
      slots.current.set(slot, entry);
      setVersion((n) => n + 1);
      return {
        update(next) {
          entry.control = next;
          setVersion((n) => n + 1);
        },
        destroy() {
          slots.current.delete(slot);
          setVersion((n) => n + 1);
        },
      };
    },
    []
  );
  useLayoutEffect(() => {
    if (!host.current) return;
    installAnswerStyles(host.current.ownerDocument);
    const created = createAnswerView(
      host.current,
      custom ? { mountRange } : {}
    );
    view.current = created;
    return () => {
      view.current = undefined;
      created.destroy();
    };
  }, [custom, mountRange]);
  useLayoutEffect(() => {
    view.current?.render(frame, input, { disabled });
  }, [frame, input, disabled, custom]);
  return createElement(
    'div',
    { ref: host, className: 'tp-answer-view' },
    Range
      ? [...slots.current].map(([slot, { id, control }]) =>
          createPortal(createElement(Range, control), slot, String(id))
        )
      : null
  );
}

export type IntelligentAnswerProps = {
  readonly components?: AnswerComponents;
  /** Replaces any of the English strings. */
  readonly labels?: Partial<AnswerLabels>;
  /**
   * Worker policy, visibility target and runtime loader. Keep it stable.
   * Under `workers: 'managed'` or `'pooled'` the block watches its own
   * element unless `target` names another.
   */
  readonly options?: AnswerBindingOptions;
} & (
  | {
      /** One interactive block of a message row. */
      readonly part: InteractivePart;
      /**
       * The id of that row. `part.key` is unique only within one message, so
       * pass this whenever one mounted block can be handed blocks of
       * different messages.
       */
      readonly rowId?: string;
      /**
       * Remembers where people leave the controls. It needs `rowId`. See
       * `createAnswerSettings`.
       */
      readonly settings?: AnswerSettings;
      readonly source?: never;
    }
  | {
      /** An endpoint, a response factory, compiler programs or a feed. Keep it stable. */
      readonly source: AnswerSource;
      readonly part?: never;
      readonly rowId?: never;
      readonly settings?: never;
    }
);

function Shell({
  answer,
  phase,
  components,
  labels: custom,
  host,
}: {
  host: RefObject<HTMLDivElement | null>;
  answer: AnswerSnapshot & AnswerActions;
  phase: InteractivePart['phase'] | 'source';
  components?: AnswerComponents;
  labels?: Partial<AnswerLabels>;
}) {
  const labels = useMemo(() => mergeLabels(custom), [custom]);
  useLayoutEffect(() => installAnswerStyles(document), []);
  const incomplete = phase === 'incomplete';
  const failed = !incomplete && answer.status === 'error';
  const usable = !incomplete && !failed && !!answer.frame?.nodes.length;
  // Streaming and closed blocks can still change or be withdrawn.
  const provisional =
    !incomplete &&
    !failed &&
    (phase === 'source' ? answer.status !== 'ready' : phase !== 'complete');
  return createElement(
    'div',
    {
      ref: host,
      className: 'tp-answer',
      'data-phase': phase === 'source' ? undefined : phase,
      'data-status': incomplete ? 'incomplete' : answer.status,
      'aria-busy': provisional,
    },
    incomplete
      ? createElement(
          'p',
          { className: 'tp-answer__status', role: 'status' },
          labels.incomplete
        )
      : failed
      ? [
          createElement(
            'p',
            { key: 'status', className: 'tp-answer__status', role: 'status' },
            labels.unavailable
          ),
          // Compiles and runs the same source again. It makes no request.
          createElement(
            'button',
            {
              key: 'retry',
              type: 'button',
              className: 'tp-answer__retry',
              onClick: answer.retry,
            },
            labels.retry
          ),
        ]
      : usable
      ? createElement(AnswerView, {
          frame: answer.frame,
          input: answer.input,
          components,
        })
      : createElement('div', {
          className: 'tp-answer__skeleton',
          role: 'status',
          'aria-label': labels.loading,
        })
  );
}
// The block's own element, for a worker policy that follows visibility. The
// function keeps one identity, so it never restarts the answer.
function useOwnElement() {
  const host = useRef<HTMLDivElement>(null);
  const own = useCallback(() => host.current, []);
  return [host, own] as const;
}
function PartAnswer(
  props: IntelligentAnswerProps & { readonly part: InteractivePart }
) {
  const { part, rowId, options, settings } = props;
  const [host, own] = useOwnElement();
  const answer = usePartAnswer(part, { ...watchOwn(options, own), rowId });
  // What the reporter reads when a message is sent.
  const now = useRef({ settings, rowId, part });
  useLayoutEffect(() => {
    now.current = { settings, rowId, part };
  });
  const [reporter] = useState(() =>
    createSettingsReporter(
      () => now.current.settings,
      () => ({ message: now.current.rowId, block: now.current.part.index })
    )
  );
  const shown =
    part.phase === 'incomplete' || answer.status === 'error'
      ? null
      : answer.frame;
  useLayoutEffect(() => reporter.frame(shown), [reporter, shown]);
  useEffect(() => reporter.release, [reporter]);
  const send = answer.input;
  const input = useCallback<AnswerInput>(
    (index, value) => {
      reporter.used();
      send(index, value);
    },
    [reporter, send]
  );
  return createElement(Shell, {
    ...props,
    host,
    answer: { ...answer, input },
    phase: part.phase,
  });
}
function SourceAnswer(
  props: IntelligentAnswerProps & { readonly source: AnswerSource }
) {
  const [host, own] = useOwnElement();
  const answer = useAnswer(props.source, watchOwn(props.options, own));
  return createElement(Shell, { ...props, host, answer, phase: 'source' });
}

/**
 * The ready-made block: a placeholder until the first usable frame, then live
 * controls. A block that can still change is marked `aria-busy`. A block that
 * did not finish, or that the compiler or the guest refused, is replaced by
 * a `role="status"` message; a refused block also offers Retry, which runs
 * the same source again locally. Nothing here makes a request or asks a model
 * to repair anything.
 */
export function IntelligentAnswer(props: IntelligentAnswerProps): ReactElement {
  return props.part
    ? createElement(PartAnswer, { ...props, key: props.part.key })
    : createElement(SourceAnswer, props);
}
