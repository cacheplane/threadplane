import type { Program, EarlyControl } from './language.js';
export type { Program } from './language.js';

export type Chart = {
  type: 'chart';
  kind: 'bar' | 'line';
  title: string;
  unit: string;
  points: [string, number][];
};
/**
 * A color of the page's theme by name, or a color of its own as `#rrggbb`.
 * The last four say what a thing means: fine, take care, wrong, and for
 * your information.
 */
export type Paint =
  | 'signal'
  | 'ink'
  | 'muted'
  | 'tint'
  | 'paper'
  | 'good'
  | 'warn'
  | 'bad'
  | 'info'
  | `#${string}`;
export type PointerPhase = 'down' | 'move' | 'up' | 'cancel';
/**
 * One item of a view. Ask for its `tag` first: a field is only ever on the
 * tags that hold it, and a few names mean another thing on another tag. The
 * last nine tags each draw one thing by themselves and hold no other item: a
 * listing, a string taken apart, a plot, a graph, a sequence, a meter, a
 * timeline, a formula and a list of steps.
 */
export type ViewItem = {
  tag:
    | 'stack'
    | 'row'
    | 'box'
    | 'grid'
    | 'input'
    | 'select'
    | 'metric'
    | 'chart'
    | 'table'
    | 'polyline'
    | 'polygon'
    | 'button'
    | 'text'
    | 'svg'
    | 'g'
    | 'path'
    | 'arc'
    | 'rect'
    | 'circle'
    | 'ellipse'
    | 'sector'
    | 'line'
    | 'note'
    | 'badge'
    | 'facts'
    | 'details'
    | 'choice'
    | 'code'
    | 'tokens'
    | 'plot'
    | 'graph'
    | 'sequence'
    | 'meter'
    | 'timeline'
    | 'formula'
    | 'steps';
  depth: number;
  /** What it says. For a text field, what it holds. */
  text?: string;
  /** The most a text field takes, in UTF-16 code units. */
  maxLength?: number;
  /** Enter in this field does something. */
  enter?: true;
  /**
   * The number of the last edit of a text field that `text` answers. The
   * client adds it. A field with a later one holds text still on its way.
   */
  heard?: number;
  label?: string;
  press?: true;
  pointer?: true;
  keyboard?: true;
  /** The person can drag it. The host moves it with a pointer and with keys. */
  drag?: true;
  /** How far it goes each way. Only one of the two means along that axis only. */
  dragX?: [number, number];
  dragY?: [number, number];
  pressed?: boolean;
  change?: true;
  columns?: number;
  points?: [number, number][];
  /** A `time` holds a time of day in `value`, `min` and `max`: whole minutes after midnight, 0 to 1439. Its `step` is in minutes. */
  type?: 'range' | 'number' | 'checkbox' | 'text' | 'time';
  min?: number;
  max?: number;
  step?: number;
  /** A number control's value, or the position of the option a select or a choice has. */
  value?: number;
  /** What a control or a draggable shape says for its value, such as "$6.40". */
  display?: string;
  options?: string[];
  /** A chart of bars or of lines. A `meter`: a straight scale, an arc, or parts side by side. */
  kind?: 'bar' | 'line' | 'dial' | 'stack';
  unit?: string;
  /** A chart's categories. Each series has one value for each. */
  labels?: string[];
  series?: [string, number[]][];
  /**
   * What to point out. A chart: the position of the category. `tokens`,
   * `sequence`, `formula` and `steps`: the position of one part, message,
   * line or step, from 0. `timeline`: a position on its axis. `plot`: an x.
   * `code`: the places of its lines, from 1.
   */
  mark?: number | number[];
  /**
   * The positions of the rows of a table to point out, in their order. A
   * `meter`: named places on its scale.
   */
  marks?: number[] | [at: number, text: string, paint?: Paint][];
  /**
   * The person can slide along the chart to move the mark, or press a row of
   * the table. Either sends `viewChart(i, 0, position)`. So does a part of
   * `tokens`, a message of a `sequence` and a step of `steps` that has it.
   */
  scrub?: true;
  /** What the values of the first series add up to, whichever the person moves. */
  total?: number;
  /** A table's column names. Each row has one cell for each. */
  head?: string[];
  /** The rows of a table, or those of facts: a name and a value each. */
  rows?: string[][];
  /**
   * The cells of a table that say what they mean: the row, the column and
   * `good`, `warn`, `bad` or `info`, row by row.
   */
  tones?: [row: number, column: number, tone: 'good' | 'warn' | 'bad' | 'info'][];
  /** One short line under the value of a metric. */
  detail?: string;
  checked?: boolean;
  disabled?: boolean;
  /** Details start open. After that the page keeps what the reader does. */
  open?: true;
  size?: 'small' | 'large';
  /** The color of words. A note, a badge or a metric has `good`, `warn`, `bad` or `info`. */
  tone?: Paint;
  fill?: Paint;
  stroke?: Paint;
  x?: number;
  y?: number;
  cx?: number;
  cy?: number;
  r?: number;
  /** Where a sector begins, from its center. */
  inner?: number;
  /** The steps of a path, as SVG writes them in `d`. */
  d?: string;
  /** Degrees clockwise: a group about its own origin, or about `cx` and `cy` from it, and the words of a text about their place. */
  rotate?: number;
  /** How many times larger a group draws what is in it. */
  scale?: number;
  /** From 0, which is not there, to 1. */
  opacity?: number;
  /** The ends of a line, a polyline, a path or an arc that have an arrowhead. */
  arrow?: 'start' | 'end' | 'both';
  /** The length of each dash of a dashed line. */
  dash?: number;
  /** Round ends for a line, a polyline, a path or an arc. */
  cap?: 'round';
  /** The end of the words of a text in a drawing that is at its `x`. Their middle, if none. */
  anchor?: 'start' | 'middle' | 'end';
  weight?: 'bold';
  /** The angles of a sector or an arc in degrees, clockwise from the top. An arc with `to` below `from` goes the other way. */
  from?: number;
  to?: number;
  rx?: number;
  ry?: number;
  width?: number;
  height?: number;
  x1?: number;
  x2?: number;
  y1?: number;
  y2?: number;
  strokeWidth?: number;
  /**
   * `code`: its lines, none with a line break. `formula`: one formula as it
   * is typed on each. `plot`: up to 6 lines of up to 256 points each.
   */
  lines?: string[] | PlotSeries[];
  /**
   * `tokens`: each piece of the string, what it means, and a color. A piece
   * without a meaning is a separator. `meter` of kind `stack`: each part by
   * name, its amount, and a color.
   */
  parts?:
    | [text: string, meaning: string, paint?: Paint][]
    | [name: string, amount: number, paint?: Paint][];
  /** `code`: as the answer calls it, such as `py` or `bash`. */
  language?: string;
  /** `code`: the places of the lines that are new, and of those that are gone, from 1. */
  add?: number[];
  remove?: number[];
  /** `code`: whether the lines are numbered. Left out, the page decides. */
  numbers?: boolean;
  /** `code`: the number of the first line, 1 if left out. */
  start?: number;
  /** `plot`: what each axis measures, with the unit in brackets at the end. */
  xTitle?: string;
  yTitle?: string;
  /** `plot`: up to 6 regions of 3 to 256 corners each. */
  areas?: PlotSeries[];
  /** `plot`: up to 12 named points that do not move. */
  dots?: [name: string, x: number, y: number, paint?: Paint][];
  /** `plot`: up to 8 dashed lines across it, at a value of one axis. */
  rules?: [name: string, axis: 'x' | 'y', value: number, paint?: Paint][];
  /** `plot`: a point the reader can take hold of where it has `drag`. */
  handle?: Point;
  /** `plot`: where its axes begin and end. On a log axis both are above zero. */
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  logX?: true;
  logY?: true;
  /**
   * `plot`: where a mark with `scrub` goes: its first place, its last, and
   * the steps between. It sends `viewMark(i, n)` for step `n`.
   */
  slide?: [from: number, to: number, steps: number];
  /**
   * `plot`: where a handle with `drag` goes, as for the mark: across, then
   * up. It sends `viewChart(i, 1, nx + 10000 * ny)` for step `nx` across and
   * `ny` up.
   */
  grid?: [fromX: number, toX: number, stepsX: number, fromY: number, toY: number, stepsY: number];
  /** `graph`: the words of each node, and its color or `''`. */
  nodes?: [text: string, paint: Paint | ''][];
  /** `graph`: lines between nodes by their positions, and what each says. */
  edges?: [from: number, to: number, text: string][];
  layout?: 'tree' | 'flow' | 'ring' | 'line' | 'stack';
  /** `graph`: its lines have no direction. */
  directed?: false;
  /** `graph`: the positions of the nodes to point out, in the order of a path. With `press`, a node sends `viewMark(i, position)`. */
  marked?: number[];
  /** `sequence`: who takes part, side by side. */
  actors?: string[];
  /** `sequence`: who sends to whom, by position, the words, and `reply`, `note` or `''` for a call. */
  messages?: [from: number, to: number, text: string, kind: '' | 'reply' | 'note'][];
  /** `meter`: colored stretches of its scale, in order. */
  zones?: [from: number, to: number, paint: Paint][];
  /** `timeline`: positions are minutes after midnight, or seconds, minutes or hours as its unit says. */
  format?: 'clock' | 'duration';
  /** `timeline`: what lasts from one position to another. One that ends where it starts is a moment. */
  spans?: [name: string, from: number, to: number, paint: Paint, detail?: string][];
  /** `timeline`: positions the answer named on its axis. */
  ticks?: [at: number, text?: string][];
  /** `steps`: each step, and a second line for it, which is `''` for none. */
  items?: [text: string, detail: string][];
  /** `steps`: which of them are done. With `change`, a tick sends `viewChart(i, position, 1)` and clearing it `viewChart(i, position, 0)`. */
  done?: boolean[];
};
/** A place on the two axes of a plot. */
type Point = [x: number, y: number];
/** A line or a region of a plot: its name, its points and its color. */
type PlotSeries = [name: string, points: Point[], paint?: Paint];
export type AnswerUiNode =
  | { type: 'view'; items: ViewItem[] }
  | { type: 'button'; label: string; disabled: boolean }
  | {
      type: 'resource';
      name: string;
      args: number[];
      dependsOn?: string[];
      debounceMs: number;
      refreshMs: number;
    }
  | { type: 'command'; name: string; resource: string }
  | { type: 'timer'; command: string }
  | EarlyControl
  | { type: 'metric'; label: string; value: string }
  | Chart
  | { type: 'table'; rows: [string, string][] }
  | { type: 'text'; value: string };
/** What a person did in a text field, or Enter in any field. See `viewText`. */
export interface TextEdit {
  /** Zero-based place of the field in its view. */
  readonly item: number;
  /** Its label, to find it when the page has yet to draw that it moved. */
  readonly label?: string;
  /** All that the field holds now. */
  readonly text?: string;
  /** Enter was pressed. There is no `text` then. */
  readonly enter?: true;
  /** What the field held before, to keep typing apart from what the answer did. */
  readonly from?: string;
  /** Counts up. A frame answers it with `heard`. */
  readonly n?: number;
  /**
   * The person is done, so a refused text gives way to the last good one. With
   * nothing typed since, `from` is the same text and `n` the same number, and
   * an answer that took the text does not hear of it again.
   */
  readonly final?: true;
}
/** What `answer.input` takes: a number for most controls, an edit for text. */
export type InputValue = number | TextEdit;
/** An append-only node index, stable for the lifetime of one answer. */
export type NodeId = number;
/** Treat nodes as immutable. Use the index as the key, including when labels change. */
export interface Frame {
  revision: number;
  nodes: AnswerUiNode[];
}
export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'program'; program: Program }
  | { type: 'error'; message: string }
  | { type: 'done'; revision: number };
export type AnswerUiPhase =
  | 'idle'
  | 'starting'
  | 'active'
  | 'suspending'
  | 'suspended'
  | 'restoring'
  | 'disposed';
export interface AnswerUiHandle {
  /** Install the next revision in order. Use only authenticated compiler output. */
  install(program: Program): void;
  /** Wait for onFrame to return for an installed revision. Rejects on disposal. */
  whenFrame(revision: number): Promise<void>;
  /** Zero-based node index. Send 1 for a button, a one-based position for view presses, viewChange(itemIndex, value) for view inputs, or viewText(itemIndex, text) for text fields. */
  input(index: NodeId, value: InputValue): void;
  /** Release the worker or pooled lease and stop observing visibility. */
  dispose(): void;
}
export interface WorkerPool {
  /** Number of physical workers, including warm idle workers. */
  readonly size: number;
  /** End every remaining lease. A disposed pool cannot be reused. */
  dispose(): void;
}
export interface PoolOptions {
  /** Maximum concurrent workers. Defaults to two. */
  size?: number;
  /** Idle retention in milliseconds, default 10000. */
  idleMs?: number;
  /** Use the experimental 8 MiB build for every worker in this pool. */
  compact?: boolean;
  onSize?: (workers: number) => void;
}
export type InputRejection = { revision: number } & (
  /**
   * The edit was undone. In a view, `item` is the place of its control in the
   * frame this came with. `conflictIndex` names the control to change first,
   * when one is known.
   */
  | {
      code: 'constraint';
      index: NodeId;
      item?: number;
      conflictIndex?: NodeId;
    }
  /** The answer changed first, and the edit no longer meant the same. */
  | { code: 'stale-input'; index: NodeId }
  /**
   * No edit at all: a clock led to something that cannot be drawn. It stands
   * still until the next accepted edit. Told once, until the clock has made a
   * step again or its button was pressed again.
   */
  | { code: 'clock-stopped'; index?: undefined }
);
export interface AnswerUiError {
  /**
   * `runtime-unavailable`: a file of this package did not load, and browsers
   * remember that until the page is loaded again.
   */
  code:
    | 'runtime-unavailable'
    | 'invalid-program'
    | 'worker-failed'
    | 'timeout'
    | 'invalid-reply'
    | 'restore-failed'
    | 'guest-failed'
    | 'host-failed';
  /** Last committed revision, or zero if no frame was accepted. */
  revision: number;
}
export type AnswerUiHandleOptions = {
  /** An optional visibility target. Offscreen suspension has a 400 ms delay. */
  target?: Element;
  /**
   * With a target: draw every revision the answer is given wherever it is,
   * and suspend it off screen once it has. Left out, an answer that was
   * never on screen does not start until it is.
   */
  drawOffscreen?: boolean;
  onFrame: (frame: Frame) => void;
  /** Called once on terminal failure. Discard the session and show a fallback. */
  onError: (error: AnswerUiError) => void;
  /** After onFrame restores a rejected draft. The answer remains interactive. */
  onInputRejected?: (reason: InputRejection) => void;
  onPhase?: (phase: AnswerUiPhase) => void;
} & (
  | { pool: WorkerPool; compact?: never }
  | { pool?: never; compact?: boolean }
);
export interface AnswerUiSnapshot {
  readonly frame: Frame | null;
  readonly phase: AnswerUiPhase;
  readonly status: 'idle' | 'loading' | 'streaming' | 'ready' | 'error';
  readonly rejection: InputRejection | null;
  /**
   * `runtime-unavailable`: a file of this package failed to load. `retry`
   * cannot help, because browsers remember that until the page is loaded
   * again: offer a reload. A `timeout` can be such a file that is still on
   * its way, and `retry` waits for it again.
   *
   * `source-refused`: the program of a message part does not compile. The
   * same source fails the same way each time, so `retry` cannot help, and
   * the console has the reason. A new version of the block starts by itself.
   *
   * `source-failed`: the request, the stream or the message failed.
   */
  readonly error:
    | AnswerUiError
    | {
        code: 'source-refused' | 'source-failed';
        revision: number;
      }
    | null;
}

/**
 * One interactive block of a message. Structurally the `AnswerUiPart` of
 * `@threadplane/content/messages`, declared here so the declarations of this
 * package do not need that package installed.
 */
export interface AnswerUiPart {
  readonly type: 'answer-ui';
  /** `${index}:${epoch}`. One feed and one guest per key. */
  readonly key: string;
  readonly index: number;
  readonly position: number;
  /** Bumps when the block's source is replaced rather than extended. */
  readonly epoch: number;
  /** Untrusted input for the compiler. Never evaluated by the host. */
  readonly source: string;
  readonly phase: 'streaming' | 'closed' | 'complete' | 'incomplete';
  readonly reason?: 'unclosed' | 'limit';
}
