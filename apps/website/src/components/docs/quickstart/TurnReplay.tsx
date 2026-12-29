'use client';

import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useStepper } from '../../blog/figures/Stepper';
import { DELAY_MS, QUESTION } from '../../../lib/quickstart-example';
import { describeStep, middle, turn } from './turn-data';
import '../../../styles/quickstart-turn.css';

export function TurnReplay({ framework }: { framework: 'angular' | 'react' }) {
  const { step, last, playing, play, reset } = useStepper(
    turn.length,
    DELAY_MS,
    middle
  );
  const current = turn[step];
  const stage = step === 0 ? 0 : step === last ? 2 : 1;
  const angular = framework === 'angular';
  const controls = [
    { name: 'Send', to: 0 },
    { name: 'Stream', to: middle },
    { name: 'Complete', to: last },
  ];
  const note = describeStep(step);
  return (
    <figure className="qs-turn" aria-label="One turn with the scripted agent">
      <div className="qs-turn-steps" role="group" aria-label="Turn stages">
        {controls.map(({ name, to }, i) => (
          <button
            key={name}
            type="button"
            data-mdx-chrome
            aria-current={stage === i ? 'step' : undefined}
            onClick={() => reset(to)}
          >
            <span aria-hidden="true">{i + 1}</span>
            {name}
          </button>
        ))}
      </div>
      <div className="qs-turn-body">
        <div className="qs-turn-chat">
          <div className="qs-turn-question">
            <span className="qs-turn-sr">You asked </span>
            {QUESTION}
          </div>
          <div className="qs-turn-reply">
            {current.id && (
              <>
                <img
                  src="/brand/logo-180.png"
                  alt="Assistant"
                  width="24"
                  height="24"
                />
                <span>
                  {current.text}
                  {stage === 1 && <i aria-hidden="true" />}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="qs-turn-state">
          <div>
            <span>{angular ? 'agent.status()' : 'useAgent().status'}</span>
            <strong data-status={current.status}>{current.status}</strong>
          </div>
          <div>
            <span>
              {angular
                ? 'agent.messages().length'
                : 'useAgent().messages.length'}
            </span>
            <strong>{current.count}</strong>
          </div>
          <div>
            <span>Assistant message ID</span>
            <strong>{current.id ?? '—'}</strong>
          </div>
        </div>
      </div>
      <figcaption>
        <div
          className="qs-turn-controls"
          role="group"
          aria-label="Replay controls"
        >
          <button
            type="button"
            data-mdx-chrome
            aria-label="Previous step"
            aria-disabled={step === 0}
            onClick={() => step > 0 && reset(step - 1)}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            data-mdx-chrome
            className="qs-turn-play"
            onClick={play}
          >
            {playing ? (
              <Pause aria-hidden="true" />
            ) : (
              <Play aria-hidden="true" />
            )}
            {playing ? 'Pause' : 'Replay'}
          </button>
          <button
            type="button"
            data-mdx-chrome
            aria-label="Next step"
            aria-disabled={step === last}
            onClick={() => step < last && reset(step + 1)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        <span>{note}</span>
        <span className="qs-turn-sr" role="status">
          {!playing &&
            `Step ${step + 1} of ${last + 1}. ${current.text} ${note}`}
        </span>
      </figcaption>
    </figure>
  );
}
