import { lazy, Suspense } from 'react';
import { registerPreview } from '../galleries/landing';
import {
  DELAY_MS,
  messages,
  REPLY,
  tokensForReply,
} from '../src/lib/quickstart-example';

const AngularChat = lazy(() => import('./quickstart-angular'));
const ReactChat = lazy(() => import('./quickstart-react'));

registerPreview('tp-quickstart-chat', (host) => {
  // Read the current attribute once per submit. Changing it mid-stream
  // leaves the active answer and all previous messages alone.
  const tokens = () => tokensForReply(host.dataset.reply ?? REPLY);
  return (
    <Suspense fallback={null}>
      {host.dataset.framework === 'react' ? (
        <ReactChat tokens={tokens} />
      ) : (
        <AngularChat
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
});
