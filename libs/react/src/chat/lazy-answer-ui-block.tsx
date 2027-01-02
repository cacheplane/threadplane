'use client';
import { lazy, Suspense, useContext, useEffect, useState, type ComponentProps } from 'react';
import type { AnswerUiMessageBlock as Loaded } from './answer-ui-block.js';
import { GenerativeUiSkeleton } from './genui-skeleton.js';
import { TranscriptHostContext } from './internal/transcript-host.js';
import { SurfaceBoundary, WaitingCard } from './surface.js';

const Block = lazy(async () => {
  const { AnswerUiMessageBlock } = await import('./answer-ui-block.js');
  return { default: AnswerUiMessageBlock };
});

function Code({ source }: { source: string }) {
  return (
    <div className="tp-markdown">
      <pre dir="ltr">
        <code>{source}</code>
      </pre>
    </div>
  );
}

function Pending({ part, message, options }: ComponentProps<typeof Loaded>) {
  const memory = useContext(TranscriptHostContext)?.answerUi;
  const answerUi = options?.answerUi;
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 30_000);
    return () => clearTimeout(timer);
  }, []);
  // Suspense still replaces the code when the original import settles.
  if (late) return <Code source={part.source} />;
  if (part.phase === 'incomplete')
    return <p className="tp-chat-generative-ui__status">{'\xa0'}</p>;
  if (memory && !memory.has(message.id))
    return <WaitingCard labels={answerUi ? answerUi.labels : undefined} />;
  // Only a block that will run is being built.
  return (
    <div
      className="tp-chat-generative-ui"
      data-kind="answer-ui"
      data-phase={part.phase}
    >
      {/* Silent: the block says itself what it waits for. */}
      <GenerativeUiSkeleton label={options?.skeletonLabel} announce={false} />
    </div>
  );
}

// Only browser chat defers the block and its renderer. A server that is
// handed the blocks renders them in one pass.
export function AnswerUiMessageBlock(props: ComponentProps<typeof Loaded>) {
  return (
    <SurfaceBoundary source="" fallback={<Code source={props.part.source} />}>
      <Suspense fallback={<Pending {...props} />}>
        <Block {...props} />
      </Suspense>
    </SurfaceBoundary>
  );
}
