'use client';

import {
  createElement,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Script from 'next/script';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { QuickstartAnswer } from '../docs/quickstart/QuickstartMedia';
import { QUESTION } from '../../lib/quickstart-example';
import { turn, middle } from '../docs/quickstart/turn-data';
import cafe from './cafe-recording.json';
import trip from './trip-recording.json';

export const exercises = {
  stream: 'Streaming and live chat',
  reply: 'Scripted reply',
  cafe: 'Client tool',
  answer: 'Intelligent Answer UI',
  picker: 'Google A2UI',
  itinerary: 'Vercel json-render',
};

type Framework = 'angular' | 'react';
export type Exercise = keyof typeof exercises;
type Fields = Record<string, string | number | boolean | null>;

function Inspector({
  label,
  fields,
  children,
}: {
  label: string;
  fields: Fields;
  children?: ReactNode;
}) {
  return (
    <div className="wb-inspector">
      <div className="wb-source">{label}</div>
      <dl aria-live="polite" aria-atomic="true">
        {Object.entries(fields).map(([field, value]) => (
          <div key={field}>
            <dt>{field}</dt>
            <dd data-kind={typeof value}>{String(value)}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}

function Steps({
  label,
  index,
  count,
  select,
}: {
  label: string;
  index: number;
  count: number;
  select: (value: number) => void;
}) {
  return (
    <div className="wb-steps" role="group" aria-label={label}>
      <button
        type="button"
        aria-label="Previous step"
        disabled={!index}
        onClick={() => select(index - 1)}
      >
        <ChevronLeft size={18} />
      </button>
      <input
        type="range"
        min={1}
        max={count}
        value={index + 1}
        aria-label={label}
        onChange={(event) => select(event.currentTarget.valueAsNumber - 1)}
      />
      <span>
        {index + 1} / {count}
      </span>
      <button
        type="button"
        aria-label="Next step"
        disabled={index === count - 1}
        onClick={() => select(index + 1)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

function Reply() {
  const [index, select] = useState(middle);
  const frame = turn[index];
  return (
    <>
      <div className="wb-stage">
        <div className="wb-question">{QUESTION}</div>
        <div className="wb-response">
          {frame.text}
          {frame.status === 'running' && <i />}
        </div>
        <Steps
          label="Reply step"
          index={index}
          count={turn.length}
          select={select}
        />
      </div>
      <Inspector
        label="Session snapshot"
        fields={{
          status: frame.status,
          'messages.length': frame.count,
          'assistant.id': frame.id,
          'assistant.text': frame.text || null,
        }}
      />
    </>
  );
}

// Indices refer to the same numbered observations shown in the full timeline.
const checkpoints = [10, 11, 14, 17, 18];
function Streaming() {
  const [number, select] = useState(14);
  const frame = trip.frames[number - 1];
  const response = frame.messages[1];
  return (
    <>
      <div className="wb-stage">
        <div
          className="wb-frame-buttons"
          role="group"
          aria-label="Jump to observation"
        >
          {checkpoints.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={number === n}
              onClick={() => select(n)}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="wb-response">
          {response?.text || 'Waiting for the first words…'}
        </div>
      </div>
      <Inspector
        label={`Observation ${number} / ${trip.frames.length}`}
        fields={{
          'HTTP status': frame.requests.at(-1)?.status ?? null,
          'messages.length': frame.messages.length,
          busy: frame.state?.busy ?? null,
          canSubmit: frame.state?.canSubmit ?? null,
          outcome: frame.state?.outcome ?? null,
        }}
      />
    </>
  );
}

function Cafe() {
  const [index, select] = useState(2);
  const frame = cafe[index];
  const result = cafe[2].state.result;
  const sent = frame.state.messages?.find((message) => message.role === 'tool');
  const visible: Fields = {};
  if (frame.state.method) {
    visible['request'] = frame.state.method + ' ' + frame.state.path;
    visible['tools[0].name'] = frame.state.tools?.[0]?.name ?? null;
    visible['messages.length'] = frame.state.messages?.length ?? 0;
  }
  if (frame.state.id) {
    visible['id'] = frame.state.id;
    visible['status'] = frame.state.status ?? null;
  }
  if (frame.state.result) {
    visible['result.name'] = frame.state.result.name;
    visible['result.price'] = frame.state.result.price;
  }
  if (sent && 'toolCallId' in sent) {
    visible['toolCallId'] = sent.toolCallId ?? null;
    visible['content'] = sent.content ?? null;
  }
  if (frame.state.outcome) visible['outcome'] = frame.state.outcome;
  return (
    <>
      <div className="wb-stage">
        <div className="wb-question">
          {cafe[0].state.messages?.[0]?.content}
        </div>
        <Steps
          label="Tool step"
          index={index}
          count={cafe.length}
          select={select}
        />
        {index >= 2 && result ? (
          <div className="wb-card">
            <strong>{result.name}</strong> · ${result.price}
            <br />
            {result.address}
          </div>
        ) : (
          <div>{frame.label}…</div>
        )}
        {frame.state.outcome && (
          <div>{frame.state.messages?.at(-1)?.content}</div>
        )}
      </div>
      <Inspector label={frame.event} fields={visible} />
      <details className="wb-raw">
        <summary>Inspect the captured JSON</summary>
        <pre>{JSON.stringify(frame.state, null, 2)}</pre>
      </details>
    </>
  );
}

function Budget({ framework }: { framework: Framework }) {
  const answer = useRef<HTMLDivElement>(null);
  const [fields, setFields] = useState<Fields>({});
  useEffect(() => {
    const container = answer.current;
    if (!container) return;
    // Read both rendered values after the worker commits an update.
    const read = () => {
      const cups = container.querySelector<HTMLInputElement>(
        'input[type="range"]'
      );
      const total = container.querySelector('.metric b')?.textContent;
      if (cups && total) setFields({ cups: cups.valueAsNumber, Total: total });
    };
    const observer = new MutationObserver(read);
    observer.observe(container, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    read();
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div ref={answer}>
        <QuickstartAnswer framework={framework} />
      </div>
      <Inspector label="answer-ui-v1" fields={fields}>
        <pre>{'onChange={setCups}\nvalue={"$" + cups * 4}'}</pre>
      </Inspector>
    </>
  );
}

type Observation = {
  event: string;
  state:
    | { time: string[] }
    | {
        spec: {
          root: string;
          elements: { morning: { type: string; props: { stops: string[][] } } };
        };
      };
};

function AppView({
  framework,
  example,
}: {
  framework: Framework;
  example: 'picker' | 'itinerary';
}) {
  const [record, setRecord] = useState<Observation>();
  const [failed, setFailed] = useState(false);
  const [mount, setMount] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const handle = (event: Event) =>
      setRecord((event as CustomEvent<Observation>).detail);
    element.addEventListener('workbench-observe', handle);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setMount(true);
          observer.disconnect();
        }
      },
      { rootMargin: '500px' }
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      element.removeEventListener('workbench-observe', handle);
    };
  }, []);
  const fields: Fields = {};
  if (record && 'time' in record.state) {
    fields['surfaceId'] = 'visit';
    fields['component'] = 'ChoicePicker';
    fields['/time'] = JSON.stringify(record.state.time);
  } else if (record && 'spec' in record.state) {
    const { type, props } = record.state.spec.elements.morning;
    fields['root'] = record.state.spec.root;
    fields['type'] = type;
    fields['stops[0]'] = JSON.stringify(props.stops[0]);
    fields['stops[1]'] = JSON.stringify(props.stops[1]);
  }
  return (
    <>
      <div className="wb-app" ref={container}>
        {mount && (
          <>
            <link
              rel="stylesheet"
              href="/chat-gallery/workbench-views.css"
              precedence="library"
            />
            <Script
              type="module"
              src="/chat-gallery/workbench-views.js"
              onError={() => setFailed(true)}
            />
            {failed ? (
              <span role="status">
                The example couldn’t load. Reload to try again.
              </span>
            ) : (
              createElement('tp-workbench-view', {
                'data-framework': framework,
                'data-example': example,
              })
            )}
          </>
        )}
      </div>
      <Inspector label={record?.event ?? exercises[example]} fields={fields} />
    </>
  );
}

export function WorkbenchExercise({
  example,
  framework,
}: {
  example: Exercise;
  framework: Framework;
}) {
  return (
    <div
      role="group"
      aria-label={exercises[example]}
      className={'wb-lab wb-' + example}
    >
      {example === 'reply' && <Reply />}
      {example === 'stream' && <Streaming />}
      {example === 'cafe' && <Cafe />}
      {example === 'answer' && <Budget framework={framework} />}
      {(example === 'picker' || example === 'itinerary') && (
        <AppView framework={framework} example={example} />
      )}
    </div>
  );
}
