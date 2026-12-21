'use client';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { prefersReducedMotion } from './motion';

export type SpanTone = 'model' | 'code' | 'fail' | 'wait' | 'ok';

export interface TraceSpan {
  label: string;
  ms: number;
  tone?: SpanTone;
  /** A short result shown beside the label, such as "Timed out". */
  outcome?: string;
  /** Operations inside this span, drawn on their own rows under it. */
  children?: readonly TraceSpan[];
}

export interface TracePin {
  /** When the event happened, in ms from the start of the first span. */
  atMs: number;
  text: string;
}

/** 600 → "0.6 s", 5000 → "5 s". */
export function formatDuration(ms: number): string {
  return `${Number((ms / 1000).toFixed(1))} s`;
}

interface Row {
  key: string;
  span: TraceSpan;
  depth: number;
  offset: number;
}

function layout(spans: readonly TraceSpan[], start = 0, depth = 0, prefix = ''): Row[] {
  const rows: Row[] = [];
  let at = start;
  spans.forEach((span, index) => {
    const key = `${prefix}${index}`;
    rows.push({ key, span, depth, offset: at });
    if (span.children?.length) rows.push(...layout(span.children, at, depth + 1, `${key}.`));
    at += span.ms;
  });
  return rows;
}

/** How long a replay of the whole timeline takes on screen. */
const PLAY_MS = 4000;
/** Lets the marker paint at zero before its transition starts. */
const ARM_MS = 20;

type Phase = 'done' | 'ready' | 'playing';

/**
 * A trace drawn as timed bars. Each row is a span; a span's children sit on
 * the rows under it, lined up with the time they took inside it.
 *
 * With `playable`, Play runs a marker across the timeline and reveals each
 * pin as the marker reaches it. The first state is the finished trace, so a
 * reader without JavaScript sees everything; nothing plays on its own.
 */
export function TraceTimeline({
  label,
  spans,
  pins = [],
  playable = false,
}: {
  label: string;
  spans: readonly TraceSpan[];
  pins?: readonly TracePin[];
  playable?: boolean;
}) {
  const total = spans.reduce((sum, span) => sum + span.ms, 0);
  const rows = layout(spans);
  const ordered = [...pins].sort((a, b) => a.atMs - b.atMs);

  const [phase, setPhase] = useState<Phase>('done');
  const [revealed, setRevealed] = useState(ordered.length);
  // Each Play mounts a new marker, so its sweep always starts from zero.
  const [run, setRun] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = useCallback(() => {
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
  }, []);
  useEffect(() => clear, [clear]);

  const later = (ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.current = timers.current.filter((t) => t !== timer);
      run();
    }, ms);
    timers.current.push(timer);
  };

  const play = () => {
    clear();
    if (prefersReducedMotion()) {
      setRevealed(ordered.length);
      setPhase('done');
      return;
    }
    setRun((n) => n + 1);
    setRevealed(0);
    setPhase('ready');
    later(ARM_MS, () => setPhase('playing'));
    ordered.forEach((pin, index) => {
      later(ARM_MS + (pin.atMs / total) * PLAY_MS, () => setRevealed(index + 1));
    });
    later(ARM_MS + PLAY_MS, () => setPhase('done'));
  };

  const reset = () => {
    clear();
    setRevealed(0);
    setPhase('ready');
  };

  const visible = phase === 'done' ? ordered.length : revealed;
  const latest = phase === 'done' || visible === 0 ? '' : ordered[visible - 1].text;

  return (
    <div className="blog-trace" role="group" aria-label={label} data-phase={phase}>
      {playable ? (
        <div className="blog-trace-controls">
          <button type="button" data-mdx-chrome onClick={play}>
            Play
          </button>
          <button type="button" data-mdx-chrome onClick={reset}>
            Reset
          </button>
        </div>
      ) : null}
      <div className="blog-trace-chart" data-lane={String(ordered.length > 0 || playable)}>
        <ol className="blog-trace-rows">
          {rows.map(({ key, span, depth, offset }) => (
            <li key={key} className="blog-trace-row" data-depth={depth} data-tone={span.tone ?? 'code'}>
              <span className="blog-trace-label">
                {span.label}
                {span.outcome ? <span className="blog-trace-outcome">{span.outcome}</span> : null}
              </span>
              <span className="blog-trace-track" aria-hidden="true">
                <span
                  className="blog-trace-bar"
                  style={{ '--span-offset': String(offset / total), '--span-share': String(span.ms / total) } as CSSProperties}
                />
              </span>
              <span className="blog-trace-duration">{formatDuration(span.ms)}</span>
            </li>
          ))}
        </ol>
        <div className="blog-trace-axis" aria-hidden="true">
          <span>0 s</span>
          <span>{formatDuration(total)}</span>
        </div>
        {ordered.length > 0 || playable ? (
          <div className="blog-trace-overlay" aria-hidden="true">
            {playable ? <span key={run} className="blog-trace-marker" /> : null}
            {ordered.map((pin, index) => (
              <span
                key={pin.text}
                className="blog-trace-tick"
                data-visible={String(index < visible)}
                style={{ '--pin-at': String(pin.atMs / total) } as CSSProperties}
              >
                <span className="blog-trace-tick-number">{index + 1}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {ordered.length > 0 ? (
        <ol className="blog-trace-log">
          {ordered.map((pin, index) => (
            <li key={pin.text} className="blog-trace-pin" data-visible={String(index < visible)}>
              <span className="blog-trace-pin-number" aria-hidden="true">
                {index + 1}
              </span>
              <code>{pin.text}</code>
            </li>
          ))}
        </ol>
      ) : null}
      <p role="status" className="sr-only">
        {latest}
      </p>
    </div>
  );
}
