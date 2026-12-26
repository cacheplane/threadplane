'use client';
import { lazy, Suspense, useContext, type ComponentProps } from 'react';
import type { AnswerUiMessageBlock as Loaded } from './answer-ui-block.js';
import { GenerativeUiSkeleton } from './genui-skeleton.js';
import { TranscriptHostContext } from './internal/transcript-host.js';
import { SurfaceBoundary, WaitingCard } from './surface.js';

const Block = lazy(async () => {
  const { AnswerUiMessageBlock } = await import('./answer-ui-block.js');
  return { default: AnswerUiMessageBlock };
});

// Only browser chat defers the block and its renderer. A server that is
// handed the blocks renders them in one pass.
export function AnswerUiMessageBlock(props: ComponentProps<typeof Loaded>) {
  const { part, message, options } = props;
  const memory = useContext(TranscriptHostContext)?.answerUi;
  const answerUi = options?.answerUi;
  return (
    <SurfaceBoundary
      source=""
      fallback={
        <div className="tp-markdown">
          <pre dir="ltr">
            <code>{part.source}</code>
          </pre>
        </div>
      }
    >
      <Suspense
        fallback={
          // Only a block that will run is being built.
          part.phase === 'incomplete' ? (
            <p className="tp-chat-generative-ui__status">{'\xa0'}</p>
          ) : memory && !memory.has(message.id) ? (
            <WaitingCard labels={answerUi ? answerUi.labels : undefined} />
          ) : (
            <div
              className="tp-chat-generative-ui"
              data-kind="answer-ui"
              data-phase={part.phase}
            >
              {/* Silent: the block says itself what it waits for. */}
              <GenerativeUiSkeleton
                label={options?.skeletonLabel}
                announce={false}
              />
            </div>
          )
        }
      >
        <Block {...props} />
      </Suspense>
    </SurfaceBoundary>
  );
}
