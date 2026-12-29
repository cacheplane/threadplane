import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import { NodeView } from './react';
import {
  inspectPolicies,
  delivered,
  readCollection,
  readScores,
  type Collection,
  type Reply,
} from './inspection';
import { savedAnswers } from './saved';
import { replay } from './replay';
import type { Frame } from '../src/api';
import type { AnswerUiRendered } from '../src/settings';

const samples = readCollection(
  ['area', 'pancakes'].map((id, index) => {
    const saved = index ? savedAnswers.pancakes : savedAnswers.area;
    const follow = index
      ? 'And for six people?'
      : 'Just tell me why the area stays the same.';
    const text = '```answer-ui-v1\n' + saved.source + '\n```';
    return {
      id,
      turns: [saved.prompt, follow],
      replies: [
        {
          question: saved.prompt,
          text,
          marks: text
            .split('\n')
            .map((_, i, lines) => [
              i * 60,
              lines.slice(0, i + 1).join('\n').length,
            ]),
        },
        {
          question: follow,
          text: index
            ? '360 g of flour and 3 eggs.'
            : 'Moving the top sideways changes neither the base nor the perpendicular height.',
        },
      ],
    };
  })
);

type Scores = ReturnType<typeof readScores> & { name: string };

function Dashboard({ reports }: { reports: Scores[] }) {
  const baseline = reports[0];
  return (
    <section aria-label="Score comparison" className="comparison">
      {reports.map((report, index) => (
        <article key={index}>
          <h2>{report.name}</h2>
          <p>
            {report.turns} turns · {report.runs} runs
          </p>
          {report.metrics.map((m) => {
            const before = baseline.metrics.find((b) => b.name === m.name);
            const delta =
              before &&
              report.panel &&
              report.panel === baseline.panel &&
              report.diagnostic === baseline.diagnostic &&
              report.turns === baseline.turns &&
              report.runs === baseline.runs &&
              before.total === m.total
                ? m.count - before.count
                : 0;
            const regression = m.lower ? delta > 0 : delta < 0;
            return (
              <div key={m.name} className="score">
                <span>{m.name}</span>
                <strong>
                  {m.count} / {m.total}
                </strong>
                <meter aria-label={m.name} max={m.total} value={m.count} />
                {delta !== 0 && (
                  <span className={regression ? 'regression' : ''}>
                    {delta > 0 ? '+' : ''}
                    {delta} {regression ? 'worse' : 'better'}
                  </span>
                )}
              </div>
            );
          })}
        </article>
      ))}
    </section>
  );
}

function Player({
  reply,
  id,
  snapshot,
}: {
  reply: Reply;
  id: string;
  snapshot: (e: AnswerUiRendered | undefined) => void;
}) {
  const playback = useRef<ReturnType<typeof replay> | null>(null);
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'done'>(
    'ready'
  );
  const [events, setEvents] = useState<string[]>([]);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [offset, setOffset] = useState(0);
  const [failure, setFailure] = useState('');
  useEffect(() => () => playback.current?.dispose(), []);
  function start() {
    playback.current?.dispose();
    setFrames([]);
    setEvents([]);
    setFailure('');
    setOffset(0);
    snapshot(undefined);
    const start = performance.now();
    function event(note: string) {
      const stamp = Math.round(performance.now() - start);
      setEvents((list) => [...list.slice(-99), stamp + ' ms · ' + note]);
    }
    playback.current = replay(reply, id, {
      event,
      progress: setOffset,
      finish: () => setState('done'),
      show(next, controls) {
        setFrames(next);
        snapshot(controls);
      },
      fail(message) {
        setFailure(message);
        setFrames([]);
        snapshot(undefined);
        setState('done');
        event('Replay stopped');
      },
    });
    setState('playing');
    playback.current.play();
  }
  const playing = state === 'playing';
  return (
    <>
      <div className="controls">
        <button className="action" onClick={start} disabled={!!reply.error}>
          {state === 'ready' ? 'Replay' : 'Restart'}
        </button>
        {(playing || state === 'paused') && (
          <button
            onClick={() => {
              setState(playing ? 'paused' : 'playing');
              if (playing) playback.current?.pause();
              else playback.current?.play();
            }}
          >
            {playing ? 'Pause' : 'Resume'}
          </button>
        )}
        <progress
          aria-label="Reply replayed"
          max={reply.text.length || 1}
          value={offset}
        />
        <output>{state}</output>
      </div>
      {failure && <p role="alert">{failure}</p>}
      {frames.map((frame, block) => (
        <div className="tp-answer-ui-view preview" key={block}>
          {frame.nodes.map((node, i) => (
            <NodeView
              key={i}
              node={node}
              i={i}
              input={(index, value) =>
                playback.current?.input(block, index, value)
              }
            />
          ))}
        </div>
      ))}
      {events.length > 0 && (
        <details open>
          <summary>Replay timeline</summary>
          <ol className="log">
            {events
              .slice()
              .reverse()
              .map((event, i) => (
                <li key={i}>{event}</li>
              ))}
          </ol>
        </details>
      )}
    </>
  );
}

function Thread({ thread }: { thread: Collection[number] }) {
  const [turn, choose] = useState(0);
  // Only the next turn needs the snapshot. Clock frames must not recalculate policies.
  const evidence = useRef(new Map<number, AnswerUiRendered>());
  const reply = thread.replies[turn];
  const previous = evidence.current.get(turn - 1);
  const policies = inspectPolicies(
    thread.replies.slice(0, turn + 1).map((r) => r.question),
    reply,
    previous
  );
  const usage = [
    reply.model,
    reply.ms !== undefined && reply.ms + ' ms',
    reply.calls !== undefined && reply.calls + ' calls',
    reply.input !== undefined && reply.input + ' input tokens',
    reply.output !== undefined && reply.output + ' output tokens',
    reply.cost !== undefined &&
      (reply.estimated ? '≈ ' : '') + '$' + (reply.cost / 1e6).toFixed(6),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <>
      <div className="workspace">
        <aside aria-label="Conversation">
          {thread.replies.map((r, i) => (
            <button
              key={i}
              aria-current={turn === i ? 'step' : undefined}
              onClick={() => choose(i)}
            >
              <span>{i + 1}</span>
              {r.question}
            </button>
          ))}
        </aside>
        <article>
          {usage && <p>{usage}</p>}
          {reply.error && <p role="alert">{reply.error}</p>}
          <Player
            key={turn}
            reply={reply}
            id={thread.id + '.' + (turn + 1)}
            snapshot={(value) => {
              if (value) evidence.current.set(turn, value);
              else evidence.current.delete(turn);
            }}
          />
          <details open>
            <summary>Original reply · {delivered(reply)}</summary>
            <pre>{reply.text}</pre>
          </details>
          {reply.plans.length > 0 && (
            <details open>
              <summary>Agent steps</summary>
              {reply.plans.map((row, i) => (
                <section key={i}>
                  <h3>
                    Call {i + 1}
                    {reply.final === row ? ' · final' : ''}
                  </h3>
                  <pre>{JSON.stringify(row, null, 2)}</pre>
                </section>
              ))}
            </details>
          )}
          {reply.instructions && (
            <details>
              <summary>Captured instructions</summary>
              <pre>{reply.instructions}</pre>
            </details>
          )}
        </article>
      </div>
      <h2>Policy comparison</h2>
      <p>
        {previous
          ? 'Previous replay · ' +
            (previous.controls.join(', ') || 'no controls') +
            (previous.changed ? ' · edited' : '')
          : 'No preceding replay in this session'}
      </p>
      <section className="comparison">
        {policies.map((p) => (
          <article key={p.title}>
            <h3>{p.title}</h3>
            <strong>{p.decision}</strong>
            <p>{p.groups.join(', ') || 'Core components'}</p>
            <p>{p.reason}</p>
            <details>
              <summary>
                Reconstructed instructions ·{' '}
                {p.instructions.length.toLocaleString()} characters
              </summary>
              <pre>{p.instructions}</pre>
            </details>
          </article>
        ))}
      </section>
    </>
  );
}

function App() {
  const [threads, setThreads] = useState(samples);
  const [index, select] = useState(0);
  const [source, setSource] = useState('Examples · simulated timing');
  const [generation, reset] = useState(0);
  const [reports, setReports] = useState<Scores[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  function load(collection: Collection, name: string) {
    setSource(name);
    select(0);
    setThreads(collection);
    setReports([]);
    reset((v) => v + 1);
  }
  async function open(file: File) {
    setError('');
    setLoading(true);
    try {
      if (file.size > 32 * 1024 * 1024)
        throw Error('Choose a file smaller than 32 MiB.');
      const data: unknown = JSON.parse(await file.text());
      if (Array.isArray(data)) load(readCollection(data), file.name);
      else {
        const report = { ...readScores(data), name: file.name };
        setReports((older) => [...older.slice(-1), report]);
      }
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? 'Invalid JSON file.'
          : e instanceof Error
          ? e.message
          : 'Cannot open this file.'
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <header>
        <a href="/">Threadplane</a>
        <h1>Answer UI DevTools</h1>
        <div className="controls">
          <button
            disabled={loading}
            onClick={() => {
              load(samples, 'Examples · simulated timing');
              setError('');
            }}
          >
            Examples
          </button>
          <label>
            Open collection or score report
            <input
              type="file"
              accept=".json"
              disabled={loading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void open(file);
              }}
            />
          </label>
        </div>
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {reports.length ? (
          <Dashboard reports={reports} />
        ) : (
          <>
            <div className="controls">
              <select
                aria-label="Conversation"
                value={index}
                onChange={(e) => select(Number(e.target.value))}
              >
                {threads.map((t, i) => (
                  <option key={t.id} value={i}>
                    {t.id}
                  </option>
                ))}
              </select>
              <span>{source}</span>
            </div>
            <Thread key={generation + ':' + index} thread={threads[index]} />
          </>
        )}
      </main>
    </>
  );
}
const host = document.getElementById('root');
if (host) createRoot(host).render(<App />);
