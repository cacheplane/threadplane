import { lazy, Suspense } from 'react';
import { registerPreview } from '../galleries/landing';
import { COFFEE_QUESTION } from '../src/lib/quickstart-answer';

const AngularAnswer = lazy(() => import('./quickstart-answer-angular'));
const ReactAnswer = lazy(() => import('./quickstart-answer-react'));

registerPreview('tp-quickstart-answer', (host) => (
  <div className="coffee-turn" role="group" aria-label="Example conversation">
    <div className="coffee-question">
      <span>You </span>
      {COFFEE_QUESTION}
    </div>
    <div className="coffee-reply">
      <img src="/brand/logo-180.png" width="24" height="24" alt="Assistant" />
      <Suspense fallback={null}>
        {host.dataset.framework === 'react' ? (
          <ReactAnswer />
        ) : (
          <AngularAnswer />
        )}
      </Suspense>
    </div>
  </div>
));
