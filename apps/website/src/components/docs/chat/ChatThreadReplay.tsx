'use client';

import { Camera } from 'lucide-react';
import { useId, useState } from 'react';
import '../../../styles/quickstart.css';
import '../../../styles/chat-overview.css';
import '../../../styles/chat-quickstart.css';

// Last eight characters from the requests captured with each screenshot.
const threadIds = {
  angular: { first: '5bdfd3f6', fresh: '8fdfdf62' },
  react: { first: '9d233961', fresh: 'a9b88c9d' },
} as const;

const stages = {
  first: {
    label: 'First message',
    title: 'The first send creates a thread',
    detail:
      'The server returns a thread ID. Threadplane passes it to onThreadId and starts the first run.',
    alt: 'The Portland question gets suggestion 1, Powell’s Books.',
  },
  follow: {
    label: 'Follow-up',
    title: 'One thread, two runs',
    detail:
      'The second run uses the same thread ID. The graph can read both questions.',
    alt: 'The Portland question gets Powell’s Books. Asking about the coast gets suggestion 2, Cannon Beach.',
  },
  fresh: {
    label: 'After refresh',
    title: 'A new thread',
    detail:
      'The app didn’t save the ID. When you ask about the coast again, it’s the first question in a new thread.',
    alt: 'The coast question alone gets suggestion 1, Powell’s Books.',
  },
} as const;
type Stage = keyof typeof stages;

export function ChatThreadReplay({
  framework,
}: {
  framework: keyof typeof threadIds;
}) {
  const name = useId();
  const [stage, setStage] = useState<Stage>('follow');
  const { title, detail, alt } = stages[stage];
  const id = threadIds[framework][stage === 'fresh' ? 'fresh' : 'first'];
  const angular = framework === 'angular';
  const requests = ['Create thread', 'First run'];
  if (stage === 'follow') requests.push('Second run');

  return (
    <figure
      className="chat-overview chat-replay"
      aria-label="Chat screenshots and LangGraph requests"
    >
      <div className="qs-bar">
        <fieldset>
          <legend className="sr-only">Conversation step</legend>
          {(Object.keys(stages) as Stage[]).map((key) => (
            <label key={key}>
              <input
                type="radio"
                name={name}
                checked={stage === key}
                onChange={() => setStage(key)}
              />
              {stages[key].label}
            </label>
          ))}
        </fieldset>
        <span className="chat-capture">
          <Camera size={16} aria-hidden="true" />
          {angular ? 'Angular' : 'React'} screenshots
        </span>
      </div>
      <div className="qs-example" aria-live="polite" aria-atomic="true">
        <img
          src={`/screenshots/quickstart/${framework}-trip-${stage}.png`}
          alt={alt}
          width={832}
          height={angular ? 1008 : 800}
        />
        <div className="chat-trace">
          <strong>{title}</strong>
          <span>{detail}</span>
          <ol aria-label="LangGraph POST requests">
            {requests.map((label, index) => (
              <li key={label}>
                {label}
                <code>
                  <b>POST</b> /threads
                  {index > 0 && (
                    <>
                      /<em>…{id}</em>/runs/stream
                    </>
                  )}
                </code>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </figure>
  );
}
