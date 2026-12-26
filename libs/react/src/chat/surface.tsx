'use client';
import { Component, useId, type ReactNode } from 'react';
import type {
  AnswerUiPartLabels,
  MessageGenerativeUi,
} from './generative-ui.js';

/** @internal The message content a surface was built from, closed until the reader opens it. */
export function SourceDetails({
  kind,
  content,
  options,
}: {
  readonly kind: 'spec' | 'a2ui' | 'answer-ui';
  readonly content: string;
  readonly options: MessageGenerativeUi;
}) {
  const { sourceDetails } = options;
  if (!sourceDetails) return null;
  const labels = sourceDetails === true ? {} : sourceDetails;
  return (
    <details className="tp-chat-generative-ui__source" data-kind={kind}>
      <summary>{labels.summary ?? 'Details'}</summary>
      <p>
        {kind === 'spec'
          ? labels.spec ?? 'Layout source'
          : kind === 'a2ui'
          ? labels.a2ui ?? 'Response source'
          : labels.answerUi ?? 'Block source'}
      </p>
      <pre>{content}</pre>
    </details>
  );
}

/** @internal What stands in the place of a block that asks before it runs. */
export function WaitingCard({
  labels,
  number,
  onRun,
}: {
  readonly labels?: Partial<AnswerUiPartLabels>;
  /** Tells the button from those of the message's other blocks. */
  readonly number?: number;
  /** Absent while the code behind the button loads: only its place is kept. */
  readonly onRun?: () => void;
}) {
  const text = useId();
  const run = labels?.run ?? 'Run';
  return (
    <div className="tp-chat-generative-ui__waiting" data-kind="answer-ui">
      <p id={text}>
        {labels?.waiting ?? 'This interactive block has not run yet.'}
      </p>
      <button
        type="button"
        disabled={!onRun}
        aria-label={number ? `${run} ${number}` : undefined}
        aria-describedby={text}
        onClick={onRun}
      >
        {run}
      </button>
    </div>
  );
}

/** @internal Content from the agent must not take the transcript down: a surface that throws gives way to `fallback`. */
export class SurfaceBoundary extends Component<
  {
    readonly source: string;
    readonly fallback: ReactNode;
    /** Told once per failure, with the source that failed. */
    readonly onError?: (source: string) => void;
    readonly children: ReactNode;
  },
  { readonly failed: boolean; readonly source: string }
> {
  override state = { failed: false, source: this.props.source };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  /** New content gets a new attempt. */
  static getDerivedStateFromProps(
    next: { readonly source: string },
    state: { readonly source: string }
  ) {
    return next.source === state.source
      ? null
      : { failed: false, source: next.source };
  }
  override componentDidCatch() {
    this.props.onError?.(this.props.source);
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** @internal Calls the application's `render` as a component, inside the boundary around it. */
export function Rendered<T>({
  render,
  value,
}: {
  readonly render: (value: T) => ReactNode;
  readonly value: T;
}) {
  return <>{render(value)}</>;
}
