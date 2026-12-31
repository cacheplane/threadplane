import { lazy, useCallback, useEffect, useState } from 'react';
import type { AgentSession } from '@threadplane/core';
import type { FakeAgentSessionInit } from '@threadplane/core/testing';
import { answerFile } from '../src/lib/answer-examples';
import { replyFrom } from '../public/quickstart/answer-ui/scripted-reply';

const AngularChat = lazy(() => import('./quickstart-angular'));
const ReactChat = lazy(() => import('./quickstart-react'));

const questions: Record<string, string> = {
  context: 'How many documents fit in 32,000 tokens?',
  schedule: 'How should we split up release day?',
  answer: 'What will 30 prints cost?',
  rush: 'Can I pick up 30 prints tomorrow?',
  temperature: 'What’s 20°C in Fahrenheit?',
  distance: 'How long is a 10 km run?',
  split: 'Can I try two distances independently?',
  plan: 'What does a team plan cost?',
  reset: 'Can I reset the headcount?',
  latency: 'How much faster is a cache hit?',
  sequence: 'What happens on a cache hit?',
  stream: 'Estimate the upload time.',
  shipping: 'How much is shipping?',
  seats: 'How much for four seats?',
  boxes: 'How many boxes for 13 mugs?',
  tokens: 'Explain a Git branch command.',
  meter: 'Will the files fit?',
  table: 'What do the two plans cost?',
  capacity: 'How many tickets are left?',
  wrong: 'How many boxes for 13 mugs?',
  truncated: 'How many tickets are left?',
};

export default function AnswerGuide({
  framework,
  variant,
}: {
  framework: 'angular' | 'react';
  variant: string;
}) {
  return <Example key={variant} framework={framework} variant={variant} />;
}

function Example({
  framework,
  variant,
}: {
  framework: 'angular' | 'react';
  variant: string;
}) {
  const file = answerFile(variant);
  const question = questions[file.slice(0, -3)];
  const saved = variant === 'saved';
  const paused = variant === 'stream' || variant === 'cut';
  const path = '/quickstart/answer-ui/' + file;
  const ask = useCallback(
    (agent: AgentSession) => void agent.submit(question),
    [question]
  );
  const [text, setText] = useState<string>();
  const [advance, setAdvance] = useState<() => void>();
  useEffect(() => {
    if (!saved && !paused) return;
    const controller = new AbortController();
    fetch(path, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.text();
      })
      .then(setText)
      .catch(() => {
        if (!controller.signal.aborted) setText('');
      });
    return () => controller.abort();
  }, [path, saved, paused]);
  if ((saved || paused) && !text) {
    return (
      <p role="status">
        {text === ''
          ? 'Could not load the reply. Try Replay.'
          : 'Loading reply…'}
      </p>
    );
  }
  const session: FakeAgentSessionInit = saved
    ? {
        messages: [
          { role: 'user', content: question },
          { role: 'assistant', content: text! },
        ],
      }
    : paused
    ? {
        async onSubmit(_, fake, options) {
          const split = text!.indexOf('value={mb / 4}');
          const reply = fake.stream({ text: text!.slice(0, split) });
          await new Promise<void>((resolve) => {
            setAdvance(() => resolve);
            options?.signal?.addEventListener('abort', () => resolve(), {
              once: true,
            });
          });
          if (fake.disposed || options?.signal?.aborted) return;
          setAdvance(undefined);
          if (variant === 'stream') reply.append(text!.slice(split));
          reply.complete(variant === 'cut' ? 'aborted' : 'success');
        },
      }
    : { onSubmit: replyFrom(path) };
  const props = {
    onSession: saved ? undefined : ask,
    renderAnswers: variant !== 'disabled',
    stepper: variant === 'stepper',
  };
  return (
    <>
      {framework === 'angular' ? (
        <AngularChat config={{ session }} {...props} />
      ) : (
        <ReactChat config={session} {...props} />
      )}
      {advance && (
        <button type="button" className="answer-advance" onClick={advance}>
          {variant === 'stream' ? 'Finish reply' : 'Stop reply'}
        </button>
      )}
    </>
  );
}
