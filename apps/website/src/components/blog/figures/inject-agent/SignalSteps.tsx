'use client';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import {
  injectAgentScenario,
  type MessageRead,
  type ThreadStep,
  type TurnStep,
} from './scenario';

interface Row {
  readonly name: string;
  readonly lines: readonly string[];
}
interface Step {
  readonly label: string;
  readonly kind: 'app' | 'backend';
  readonly announcement: string;
  readonly rows: readonly Row[];
}

const KIND = { app: 'Your code', backend: 'The backend' } as const;

/** One line per list item, or `[]` for an empty list. */
const list = (items: readonly object[]) =>
  items.length ? items.map((item) => JSON.stringify(item)) : ['[]'];
const messages = (items: readonly MessageRead[]) => list(items);

const turnSteps: readonly Step[] = injectAgentScenario.turn.map(
  (step: TurnStep) => ({
    label: step.label,
    kind: step.kind,
    announcement: step.announcement,
    rows: [
      { name: 'status()', lines: [JSON.stringify(step.status)] },
      { name: 'messages()', lines: messages(step.messages) },
      { name: 'toolCalls()', lines: list(step.toolCalls) },
      { name: 'interrupts()', lines: list(step.interrupts) },
      { name: 'The promise', lines: [step.promise] },
    ],
  })
);

const threadSteps: readonly Step[] = injectAgentScenario.threads.map(
  (step: ThreadStep) => ({
    label: step.label,
    kind: step.kind,
    announcement: step.announcement,
    rows: [
      { name: 'threadId()', lines: [JSON.stringify(step.threadId)] },
      { name: 'isThreadLoading()', lines: [String(step.isThreadLoading)] },
      { name: 'sessionEpoch()', lines: [String(step.sessionEpoch)] },
      { name: 'messages()', lines: messages(step.messages) },
    ],
  })
);

function SignalSteps({
  number,
  caption,
  steps,
  initial,
  label,
}: {
  number: number;
  caption: string;
  steps: readonly Step[];
  initial: number;
  label: string;
}) {
  const { selected, radioProps } = useRadioGroup(
    steps.length,
    undefined,
    initial
  );
  const step = steps[selected];
  const previous = selected > 0 ? steps[selected - 1] : undefined;

  return (
    <Figure number={number} width="wide" caption={caption}>
      <div className="blog-signals">
        <ol className="blog-signals-steps" role="radiogroup" aria-label={label}>
          {steps.map((item, index) => (
            <li key={item.label} role="none">
              <button
                type="button"
                data-mdx-chrome
                data-kind={item.kind}
                {...radioProps(index)}
              >
                <span className="blog-signals-kind">{KIND[item.kind]}</span>
                <code>{item.label}</code>
              </button>
            </li>
          ))}
        </ol>
        <section
          className="blog-signals-read"
          aria-label="What the agent reads"
        >
          <p className="blog-chart-pane-label">What the agent reads</p>
          <dl>
            {step.rows.map((row, index) => {
              const before = previous?.rows[index].lines.join('\n');
              const changed =
                before !== undefined && before !== row.lines.join('\n');
              return (
                <div
                  key={row.name}
                  className="blog-signals-row"
                  data-changed={changed || undefined}
                >
                  <dt>
                    <code>{row.name}</code>
                  </dt>
                  <dd>
                    {row.lines.map((line, lineIndex) => (
                      <code key={lineIndex}>{line}</code>
                    ))}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="blog-signals-note">
            Lists show the fields this figure reads.
          </p>
        </section>
        <p className="blog-visually-hidden" role="status">
          {step.announcement}
        </p>
      </div>
    </Figure>
  );
}

/** Figure 1 of the injectAgent() post: one approval turn, read through the agent's signals. */
export function AgentTurnFigure() {
  return (
    <SignalSteps
      number={1}
      label="Step in the turn"
      caption="Pick a step and read what the agent’s signals hold. A paused run is idle, with its tool call pending, its interrupt listed and the submit promise settled."
      steps={turnSteps}
      initial={injectAgentScenario.turnInitial}
    />
  );
}

/** Figure 2 of the injectAgent() post: switching threads under one agent. */
export function ThreadSwitchFigure() {
  return (
    <SignalSteps
      number={2}
      label="Step in the thread switch"
      caption="switchThread() replaces the session underneath. The agent and its signals stay the same objects and follow the new thread."
      steps={threadSteps}
      initial={injectAgentScenario.threadsInitial}
    />
  );
}
