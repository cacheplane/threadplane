import { useEffect, useState } from 'react';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { Chat } from '@threadplane/react/chat';
import { DELAY_MS, messages } from '../src/lib/quickstart-example';

// The editable reply is message text, even when it includes a code fence.
const generativeUi = { answerUi: false } as const;

export default function ReactChat({ tokens }: { tokens: () => string[] }) {
  const [session] = useState(
    () =>
      createFakeAgentSession({
        messages,
        async onSubmit(_, fake, options) {
          const stops = fake.stopCount;
          const stream = fake.stream();
          const stopped = () =>
            fake.disposed ||
            fake.stopCount !== stops ||
            options?.signal?.aborted;
          for (const word of tokens()) {
            if (stopped()) break;
            stream.append(word);
            await new Promise((resolve) =>
              window.setTimeout(resolve, DELAY_MS)
            );
          }
          const outcome = stopped() ? 'aborted' : 'success';
          stream.complete(outcome);
          return outcome;
        },
      }).session
  );
  useEffect(() => () => void session.dispose(), [session]);
  return (
    <div className="native react">
      <Chat
        session={session}
        conversationLabel="React conversation"
        generativeUi={generativeUi}
      />
    </div>
  );
}
