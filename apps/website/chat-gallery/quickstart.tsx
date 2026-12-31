import { lazy, Suspense } from 'react';
import type { AgentSession } from '@threadplane/core';
import type { FakeAgentSessionInit } from '@threadplane/core/testing';
import { registerPreview } from '../galleries/landing';
import { COFFEE_QUESTION, COFFEE_REPLY } from '../src/lib/quickstart-answer';
import {
  DELAY_MS,
  messages,
  REPLY,
  tokensForReply,
  type ChatView,
  type LocalReply,
} from '../src/lib/quickstart-example';

const AngularChat = lazy(() => import('./quickstart-angular'));
const ReactChat = lazy(() => import('./quickstart-react'));
const LocalChat = lazy(() => import('./local-chat'));
const RenderPropsChat = lazy(() => import('./render-props'));
const guidePreviews = {
  render: lazy(() => import('./guide-render')),
  migrations: lazy(() => import('./guide-upgrade')),
  a2ui: lazy(() => import('./guide-flight')),
  'answer-ui': lazy(() => import('./guide-answer')),
  shell: lazy(() => import('./guide-shell')),
  controls: lazy(() => import('./guide-controls')),
  activity: lazy(() => import('./guide-activity')),
  inspection: lazy(() => import('./guide-inspection')),
  concepts: lazy(() => import('./guide-concepts')),
  presentation: lazy(() => import('./guide-presentation')),
  rich: lazy(() => import('./guide-rich')),
  session: lazy(() => import('./guide-session')),
  thread: lazy(() => import('./guide-thread')),
};

// Let Chat decide whether the coffee block needs a Run button based on
// when it first sees the message.
const savedReply: FakeAgentSessionInit = {
  messages: [
    { role: 'user', content: COFFEE_QUESTION },
    { role: 'assistant', content: COFFEE_REPLY },
  ],
};
const newReply: FakeAgentSessionInit = {
  async onSubmit(_, fake) {
    // Show the Markdown while the reply is streaming, then finish the block.
    const block = COFFEE_REPLY.indexOf('```');
    const reply = fake.stream({ text: COFFEE_REPLY.slice(0, block) });
    await new Promise((resolve) => window.setTimeout(resolve, DELAY_MS));
    if (fake.disposed) return;
    reply.append(COFFEE_REPLY.slice(block));
    reply.complete();
  },
};
function askAboutCoffee(session: AgentSession) {
  void session.submit(COFFEE_QUESTION);
}

function streamingReply(tokens: () => string[]): FakeAgentSessionInit {
  return {
    messages,
    async onSubmit(_, fake, options) {
      const stops = fake.stopCount;
      const stream = fake.stream();
      const stopped = () =>
        fake.disposed || fake.stopCount !== stops || options?.signal?.aborted;
      for (const word of tokens()) {
        if (stopped()) break;
        stream.append(word);
        await new Promise((resolve) => window.setTimeout(resolve, DELAY_MS));
      }
      const outcome = stopped() ? 'aborted' : 'success';
      stream.complete(outcome);
      return outcome;
    },
  };
}

registerPreview(
  'tp-quickstart-chat',
  (host) => {
    const { guide, group, variant } = host.dataset;
    if (guide && group && variant) {
      const Preview = guidePreviews[group as keyof typeof guidePreviews];
      return (
        <Suspense fallback={null}>
          {group === 'props' ? (
            <RenderPropsChat
              view={variant}
              replay={host.dataset.replay === 'true'}
            />
          ) : (
            <Preview
              guide={guide}
              variant={variant}
              framework={
                host.dataset.framework === 'react' ? 'react' : 'angular'
              }
            />
          )}
        </Suspense>
      );
    }
    if (host.dataset.answer) {
      const saved = host.dataset.answer === 'saved';
      const session = saved ? savedReply : newReply;
      const onSession = saved ? undefined : askAboutCoffee;
      return (
        <Suspense fallback={null}>
          {host.dataset.framework === 'angular' ? (
            <AngularChat
              config={{ session }}
              onSession={onSession}
              renderAnswers
            />
          ) : (
            <ReactChat config={session} onSession={onSession} renderAnswers />
          )}
        </Suspense>
      );
    }
    const view = host.dataset.view as ChatView | undefined;
    const reply = host.dataset.scenario as LocalReply | undefined;
    if (reply) {
      return (
        <Suspense fallback={null}>
          <LocalChat
            angular={host.dataset.framework === 'angular'}
            reply={reply}
          />
        </Suspense>
      );
    }
    // Read the current attribute once per submit. Changing it mid-stream
    // leaves the active answer and all previous messages alone.
    const tokens = () => tokensForReply(host.dataset.reply ?? REPLY);
    return (
      <Suspense fallback={null}>
        {host.dataset.framework === 'react' ? (
          <ReactChat config={streamingReply(tokens)} view={view} />
        ) : (
          <AngularChat
            view={view}
            config={{
              session: { messages },
              delayMs: DELAY_MS,
              get tokens() {
                return tokens();
              },
            }}
          />
        )}
      </Suspense>
    );
  },
  ['data-view', 'data-variant']
);
