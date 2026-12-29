import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Braces,
  ChartColumn,
  Compass,
  PiggyBank,
  RotateCcw,
} from 'lucide-react';
import {
  AnswerUiBlock,
  AnswerUiView,
  useAnswerUiPart,
  type Frame,
} from '@threadplane/answer-ui/react';
import { Markdown } from '@threadplane/react/markdown';
import { projectExample, type ExampleId } from './answer-messages';
import { answerCode, serverCode } from './answer-sources';
import { chatCode } from './chat-code';
import { MarkdownSource, Turn } from './shared';
import type { Example } from './types';

function example(id: ExampleId, label: string, Icon: Example['Icon']): Example {
  const { question, markdown, messages } = projectExample(id);
  const [{ before, part, after }] = messages;
  return {
    id,
    label,
    Icon,
    question,
    reply: <Markdown snapshot={before} />,
    after: after && <Markdown className="after-block" snapshot={after} />,
    sources: (framework) => ({
      Markdown: markdown,
      Threadplane: answerCode(id, framework),
      Chat: chatCode(framework),
      Server: serverCode(question),
    }),
    View: () => <AnswerUiBlock part={part} rowId={id} />,
  };
}

export const examples: Example[] = [
  example('chart', 'Workday', ChartColumn),
  example('savings', 'Savings goal', PiggyBank),
  example('compass', 'Runway wind', Compass),
];

// Each cut includes the start of the next line so the parser can commit
// the preceding element. The last update closes the fence and adds the prose.
const { question, markdown, messages } = projectExample(
  'context',
  [12, 15, 17, 20]
);
const delays = [2600, 1650, 1650, 600];
const last = messages.length - 1;
const numbers = new Intl.NumberFormat('en-US');

function Trace({ frame }: { frame: Frame | null }) {
  const items =
    frame?.nodes.flatMap((node) => (node.type === 'view' ? node.items : [])) ??
    [];
  const [documents, tokens] = items.filter((item) => item.tag === 'input');
  const docs = documents?.value;
  const size = tokens?.value;
  const metric = items.find((item) => item.tag === 'metric');
  const steps: [string, ReactNode, string?][] = [
    [
      'Prompt the agent',
      <>
        Add <code>messageInstructions()</code> to the system prompt. The agent
        can put an <code>answer-ui-v1</code> block between Markdown paragraphs.
      </>,
    ],
    [
      'Compile as it streams',
      'The browser compiles complete parts of the JSX as they arrive. During replay, move the first slider before the dial appears.',
      frame
        ? `Revision ${frame.revision} · ${items.length} of 4 elements`
        : 'Compiling…',
    ],
    [
      'Run the calculation',
      'Each block has its own QuickJS instance in a browser worker, with no access to the DOM or network.',
      docs !== undefined && size !== undefined
        ? `6,000 + ${docs} × ${numbers.format(size)} = ${numbers.format(
            6000 + docs * size
          )}`
        : 'Waiting for both inputs',
    ],
    [
      'Render the frame',
      'Angular or React renders the controls, dial and metric after the host validates the frame.',
      metric?.text
        ? metric.label +
          ' · ' +
          metric.text.replace(/\d+/, (value) => numbers.format(Number(value)))
        : 'Waiting for the metric',
    ],
    [
      'Change an input',
      'The worker keeps your edits as new components arrive. Moving a slider updates the dial and the token count without another model call.',
    ],
  ];
  return (
    <ol className="notes">
      {steps.map(([title, description, sample], index) => (
        <li key={title}>
          <span className="dot">{index + 1}</span>
          <div>
            <h4>{title}</h4>
            <p>{description}</p>
            {sample && <output key={sample}>{sample}</output>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function AnswerDeepDive() {
  const section = useRef<HTMLElement>(null);
  const target = useCallback(() => section.current, []);
  const [run, setRun] = useState(0);
  const [position, setPosition] = useState(last);
  const { before, part, after } = messages[position];
  const { frame, status, error, input, rejection, retry } = useAnswerUiPart(
    part,
    {
      rowId: 'context-' + run,
      target,
    }
  );
  const streaming = position < last;
  // Start each pause only once that revision is visible. Slider edits leave
  // the revision unchanged, so they never restart the replay timer.
  const ready =
    frame !== null && frame.revision > position && status !== 'error';
  useEffect(() => {
    if (!streaming || !ready) return;
    const timer = window.setTimeout(
      () => setPosition(position + 1),
      delays[position]
    );
    return () => window.clearTimeout(timer);
  }, [position, streaming, ready]);

  function replay() {
    section.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    setRun((previous) => previous + 1);
    setPosition(0);
  }

  return (
    <section className="how-answer" id="answer-pipeline" ref={section}>
      <div className="trace-title">
        <h3 className="sub">How it works</h3>
        <button
          type="button"
          className="replay"
          disabled={streaming}
          onClick={replay}
        >
          <RotateCcw aria-hidden="true" />
          {streaming ? 'Streaming…' : 'Replay stream'}
        </button>
      </div>
      <div className="trace-grid">
        <div className="conversation">
          <Turn
            question={question}
            reply={<Markdown snapshot={before} />}
            after={
              after && <Markdown className="after-block" snapshot={after} />
            }
          >
            <div className="reply">
              <div className="meter-view">
                {status === 'error' ? (
                  error?.code === 'runtime-unavailable' ? (
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                    >
                      Reload page
                    </button>
                  ) : (
                    <button type="button" onClick={retry}>
                      Retry
                    </button>
                  )
                ) : (
                  <AnswerUiView
                    frame={frame}
                    rejection={rejection}
                    input={input}
                  />
                )}
              </div>
            </div>
          </Turn>
          <div className="replay-row">
            <details>
              <summary>
                <Braces aria-hidden="true" />
                View message
              </summary>
              <div className="source" data-format="Markdown">
                <pre>
                  <code>
                    <MarkdownSource text={markdown} />
                  </code>
                </pre>
              </div>
            </details>
          </div>
        </div>
        <Trace frame={frame} />
      </div>
    </section>
  );
}
