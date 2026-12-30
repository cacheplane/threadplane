'use client';

import {
  createElement,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactElement,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { AnswerUiSources, Frame, InputRejection } from '../api.js';
import {
  reloadPage,
  watchOwn,
  type AnswerUiActions,
  type AnswerUiBindingOptions,
  type AnswerUiSnapshot,
  type AnswerUiSource,
} from '../binding.js';
import type { AnswerUiPart } from '../part-feed.js';
import type { AnswerUiSettings, ControlBinding } from '../settings.js';
import { useAnswerUi, useAnswerUiPart } from '../react-hooks.js';
import {
  blockState,
  createAnswerUiView,
  type AnswerUiDomView,
  type AnswerUiInput,
  type RangeControl,
  type RangeMount,
} from './dom.js';
import { focusBlock, keepFocus } from './focus.js';
import { mergeLabels, type AnswerUiLabels } from './labels.js';
import { createSettingsReporter } from './settings-report.js';
import { installAnswerUiStyles } from './styles.js';

/** Controls an application replaces in the default renderer. */
export interface AnswerUiComponents {
  /** Approved evidence for this block only. Replace the map to revoke a grant. */
  readonly sources?: AnswerUiSources;
  /**
   * Renders every range: a range input inside a view and a frame-level
   * slider. Its props are the control and nothing else.
   */
  readonly range?: ComponentType<RangeControl>;
}

/** Props for rendering a single frame and routing control changes back to the caller's input handler. */
export interface AnswerUiViewProps {
  readonly frame: Frame | null;
  /** `input` from `useAnswerUi` or `useAnswerUiPart`. */
  readonly input: AnswerUiInput;
  readonly components?: AnswerUiComponents;
  /** Keep the last values on screen and send nothing. */
  readonly disabled?: boolean;
  /**
   * `rejection` from the same hook. The view then says beside the control
   * that a change was undone. Leave it out to handle that yourself.
   */
  readonly rejection?: InputRejection | null;
  /** Replaces the English of that text. */
  readonly labels?: Partial<AnswerUiLabels>;
}

/**
 * The default renderer for one frame. Markup is host-owned, every control is
 * named by its label, and focus stays on the same control across revisions.
 * Theme it with `--tp-answer-ui-ink`, `--tp-answer-ui-paper`, `--tp-answer-ui-signal`,
 * `--tp-answer-ui-muted` and `--tp-answer-ui-tint`.
 */
export function AnswerUiView({
  frame,
  input,
  components,
  disabled = false,
  rejection,
  labels,
}: AnswerUiViewProps): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<AnswerUiDomView | undefined>(undefined);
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
    installAnswerUiStyles(host.current.ownerDocument);
    const created = createAnswerUiView(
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
    view.current?.render(frame, input, { disabled, rejection, labels, sources: components?.sources });
  }, [frame, input, disabled, custom, rejection, labels, components?.sources]);
  return createElement(
    'div',
    { ref: host, className: 'tp-answer-ui-view' },
    Range
      ? [...slots.current].map(([slot, { id, control }]) =>
          createPortal(createElement(Range, control), slot, String(id))
        )
      : null
  );
}

/** Props for a React block that manages its own session from either a message part or a standalone source. */
export type AnswerUiBlockProps = {
  readonly components?: AnswerUiComponents;
  /** Replaces any of the English strings. */
  readonly labels?: Partial<AnswerUiLabels>;
  /** False says nothing beside a control whose change was undone. */
  readonly notices?: boolean;
  /**
   * Worker policy, visibility target and runtime loader. Keep it stable.
   * Under `workers: 'managed'`, `'visible'` or `'pooled'` the block watches its own
   * element unless `target` names another.
   */
  readonly options?: AnswerUiBindingOptions;
} & (
  | {
      /** One interactive block of a message row. */
      readonly part: AnswerUiPart;
      /**
       * The id of that row. `part.key` is unique only within one message, so
       * pass this whenever one mounted block can be handed blocks of
       * different messages.
       */
      readonly rowId?: string;
      /**
       * Remembers where people leave the controls. It needs `rowId`. See
       * `createAnswerUiSettings`.
       */
      readonly settings?: AnswerUiSettings;
      /** @internal */
      readonly controlBinding?: ControlBinding;
      readonly source?: never;
    }
  | {
      /** An endpoint, a response factory, compiler programs or a feed. Keep it stable. */
      readonly source: AnswerUiSource;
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
  notices = true,
  options,
  host,
}: {
  host: RefObject<HTMLDivElement | null>;
  answer: AnswerUiSnapshot & AnswerUiActions;
  phase?: AnswerUiPart['phase'];
  components?: AnswerUiComponents;
  labels?: Partial<AnswerUiLabels>;
  notices?: boolean;
  options?: AnswerUiBindingOptions;
}) {
  const labels = useMemo(() => mergeLabels(custom), [custom]);
  useLayoutEffect(() => installAnswerUiStyles(document), []);
  const { shows, status, busy } = blockState(answer, phase);
  return createElement(
    'div',
    {
      ref: host,
      className: 'tp-answer-ui',
      'data-phase': phase,
      'data-status': status,
      'aria-busy': busy,
    },
    // The same source is refused each time, so there is no Retry for it.
    shows === 'incomplete' || shows === 'refused'
      ? createElement(
          'p',
          { className: 'tp-answer-ui__status', role: 'status' },
          shows === 'refused' ? labels.unavailable : labels.incomplete
        )
      : shows === 'failed'
      ? [
          createElement(
            'p',
            { key: 'status', className: 'tp-answer-ui__status', role: 'status' },
            labels.unavailable
          ),
          // Compiles and runs the same source again. It makes no request.
          createElement(
            'button',
            {
              key: 'retry',
              type: 'button',
              className: 'tp-answer-ui__retry',
              onClick() {
                // This button is about to go.
                if (host.current) focusBlock(host.current);
                answer.retry();
              },
            },
            labels.retry
          ),
        ]
      : shows === 'unloaded'
      ? [
          createElement(
            'p',
            { key: 'status', className: 'tp-answer-ui__status', role: 'status' },
            labels.unloaded
          ),
          createElement(
            'button',
            {
              key: 'reload',
              type: 'button',
              className: 'tp-answer-ui__retry',
              onClick: () => reloadPage(options),
            },
            labels.reload
          ),
        ]
      : shows === 'usable'
      ? createElement(AnswerUiView, {
          frame: answer.frame,
          input: answer.input,
          components,
          rejection: notices ? answer.rejection : null,
          labels,
        })
      : createElement(
          'div',
          { className: 'tp-answer-ui__skeleton', role: 'status' },
          labels.loading
        )
  );
}
// The block's own element, for a worker policy that follows visibility. The
// function keeps one identity, so it never restarts the answer.
function useOwnElement() {
  const host = useRef<HTMLDivElement>(null);
  const own = useCallback(() => host.current, []);
  return [host, own] as const;
}
function PartBlock(
  props: AnswerUiBlockProps & { readonly part: AnswerUiPart }
) {
  const { part, rowId, options, settings, controlBinding } = props;
  const [host, own] = useOwnElement();
  const answer = useAnswerUiPart(part, { ...watchOwn(options, own), rowId });
  // What the reporter reads when a message is sent.
  const now = useRef({ settings, rowId, part });
  useLayoutEffect(() => {
    now.current = { settings, rowId, part };
  });
  useLayoutEffect(() => {
    if (host.current)
      keepFocus(host.current, () => ({
        row: now.current.rowId,
        part: now.current.part,
      }));
  }, [host]);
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
  const complete = part.phase === 'complete' && answer.status === 'ready';
  useLayoutEffect(
    () => reporter.frame(shown, complete, answer.rejection, controlBinding),
    [reporter, shown, complete, answer.rejection, settings, controlBinding]
  );
  useLayoutEffect(() => reporter.release, [reporter]);
  const send = answer.input;
  const input = useCallback<AnswerUiInput>(
    (index, value) => {
      reporter.used();
      return send(index, value);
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
function SourceBlock(
  props: AnswerUiBlockProps & { readonly source: AnswerUiSource }
) {
  const [host, own] = useOwnElement();
  const answer = useAnswerUi(props.source, watchOwn(props.options, own));
  return createElement(Shell, { ...props, host, answer });
}

/**
 * The ready-made block: a placeholder until the first usable frame, then live
 * controls. A block that can still change is marked `aria-busy`. A block that
 * did not finish, does not compile or fails is replaced by a
 * `role="status"` message. A failure also offers Retry, which runs the same
 * source again locally. A file that did not load asks for a new page. Nothing
 * here makes a request or asks a model to repair anything.
 */
export function AnswerUiBlock(props: AnswerUiBlockProps): ReactElement {
  return props.part
    ? createElement(PartBlock, { ...props, key: props.part.key })
    : createElement(SourceBlock, props);
}
