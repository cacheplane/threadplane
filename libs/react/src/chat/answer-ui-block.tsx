'use client';
import {
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Message } from '@threadplane/core';
import type { AnswerUiPart } from '@threadplane/content/messages';
import { answerUi } from '@threadplane/answer-ui/react/chat';
import type {
  AnswerUiPartLabels,
  MessageGenerativeUi,
} from './generative-ui.js';
import { GenerativeUiSkeleton } from './genui-skeleton.js';
import type { AnswerUiMemory } from './internal/answer-ui-memory.js';
import { TranscriptHostContext } from './internal/transcript-host.js';
import {
  Rendered,
  SourceDetails,
  SurfaceBoundary,
  WaitingCard,
} from './surface.js';

// Used when the application brings no `render`. Loads nothing by itself.
const builtIn = answerUi<Message>();

const LABELS: AnswerUiPartLabels = Object.freeze({
  incomplete: 'This interactive block did not finish.',
  unavailable: 'This interactive block is unavailable.',
  retry: 'Retry',
});

/**
 * Asks before a block of an earlier message runs. Its children, and with them
 * the compiler and the runtime, are not rendered until the person agrees.
 */
function Waiting({
  memory,
  id,
  part,
  several,
  labels,
  children,
}: {
  readonly memory: AnswerUiMemory;
  /** The block's place in its conversation. */
  readonly id: string;
  readonly part: AnswerUiPart;
  readonly several?: boolean;
  readonly labels: AnswerUiPartLabels;
  readonly children: ReactNode;
}) {
  const { source, phase } = part;
  const place = useRef<HTMLDivElement>(null);
  const [presses, setPresses] = useState(0);
  // A server may rename its messages after a run. What ran under another id
  // goes on. Asked once, so no card on screen starts by itself. This stays
  // mounted when a thread with the same message ids takes the place, so what is
  // known counts for the session it was known in.
  const [known] = useState(() =>
    phase !== 'streaming' && memory.finished.has(source)
      ? { memory, source }
      : undefined
  );
  // The button leaves with its card, and takes the focus along.
  useEffect(() => {
    if (presses) place.current?.focus({ preventScroll: true });
  }, [presses]);
  // Consent is for one program: what grew from it, not what replaced it.
  const agreed = memory.ran.get(id);
  const runs =
    (known?.memory === memory && known.source === source) ||
    (agreed !== undefined &&
      (source.startsWith(agreed) || agreed.startsWith(source)));
  return (
    <div ref={place} className="tp-chat-generative-ui" tabIndex={-1}>
      {runs ? (
        children
      ) : (
        <WaitingCard
          labels={labels}
          number={several ? part.index + 1 : undefined}
          onRun={() => {
            memory.ran.set(id, source);
            setPresses((count) => count + 1);
          }}
        />
      )}
    </div>
  );
}

/** Remembers the program of a block that runs, once it is whole. */
function Remembered({
  memory,
  part: { source, phase },
  children,
}: {
  readonly memory?: AnswerUiMemory;
  readonly part: AnswerUiPart;
  readonly children: ReactNode;
}) {
  useEffect(() => {
    if (phase !== 'streaming') memory?.finished.add(source);
  }, [memory, source, phase]);
  return children;
}

/**
 * @internal One interactive block of an authorized message. An incomplete
 * block is a labelled status and is never rendered; a block that throws gives
 * way to its own status and leaves the message around it alone.
 */
export function AnswerUiMessageBlock({
  part,
  message,
  several,
  options = {},
}: {
  readonly part: AnswerUiPart;
  readonly message: Message;
  /** The message has more blocks, so their Run buttons are numbered. */
  readonly several?: boolean;
  readonly options?: MessageGenerativeUi;
}) {
  const { render = builtIn.render, labels: custom } = options.answerUi || {};
  const host = useContext(TranscriptHostContext);
  const memory = host?.answerUi;
  const answerUiControls = host?.answerUiControls;
  // One object per set of labels, so a memoized renderer keeps its props.
  const labels = useMemo(() => ({ ...LABELS, ...custom }), [custom]);
  const status = (text: string) => (
    <p
      className="tp-chat-generative-ui__status"
      role="status"
      data-kind="answer-ui"
      data-phase={part.phase}
      data-reason={part.reason}
    >
      {text}
    </p>
  );
  if (part.phase === 'incomplete') return status(labels.incomplete);
  // A new epoch is a new key and so a new boundary. Within one, a block
  // that threw is tried again when its phase changes, not for every
  // token: each attempt can cost the renderer a compile and a worker.
  const block = (
    <Remembered memory={memory} part={part}>
      <SurfaceBoundary
        key={host?.answerUiSession + ':' + part.key}
        source={part.phase}
        fallback={status(labels.unavailable)}
      >
        <div
          className="tp-chat-generative-ui"
          data-kind="answer-ui"
          data-phase={part.phase}
        >
          {/* A renderer that loads on its first block must not suspend the transcript. */}
          <Suspense
            fallback={<GenerativeUiSkeleton label={options.skeletonLabel} />}
          >
            <Rendered render={render} value={{
              part, message, labels, ...(answerUiControls && { answerUiControls }),
            }} />
          </Suspense>
        </div>
      </SurfaceBoundary>
    </Remembered>
  );
  return (
    <>
      {!memory || memory.has(message.id) ? (
        block
      ) : (
        <Waiting
          memory={memory}
          id={JSON.stringify([message.id, part.index])}
          part={part}
          several={several}
          labels={labels}
        >
          {block}
        </Waiting>
      )}
      {/* Outside the boundary, so the source stays readable when the block
          fails, and open when the block is replaced. A reader can also check
          it before running a block that waits. */}
      <SourceDetails kind="answer-ui" content={part.source} options={options} />
    </>
  );
}
