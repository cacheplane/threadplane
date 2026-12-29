import type { Program, EarlyControl } from './language.js';
export type { Program } from './language.js';

/** Correlation key, attempt number, recorded field path and literal value. */
export type TraceField = [
  string,
  number,
  string,
  string | number | boolean | null
];
/** Only the application supplies these immutable, versioned sources. Replace
 * the map when the grant changes. A key is an opaque `name@revision`. */
export type AnswerUiSources = ReadonlyMap<
  string,
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'trace'; readonly fields: readonly Readonly<TraceField>[] }
  | {
      readonly kind: 'image';
      readonly blob: Blob;
      readonly alt: string;
      /** Pixel dimensions of the raster. The viewport and crop origin
       * are in CSS pixels, as are the page scroll offsets. */
      readonly width: number;
      readonly height: number;
      readonly viewport: readonly [number, number];
      readonly crop: readonly [number, number];
      readonly scale: number;
      readonly scrollX: number;
      readonly scrollY: number;
    }
>;

/** A bar or line chart with a title, a shared unit and an ordered series of labeled values. */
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
/** The stage of a pointer gesture to encode with `viewPointer`. */
export type PointerPhase = 'down' | 'move' | 'up' | 'cancel';
/**
 * One item of a view. Ask for its `tag` first: a field is only ever on the
 * tags that hold it, and a few names mean another thing on another tag. The
 * self-contained tags each draw one thing by themselves and hold no other
 * item: a listing, a string taken apart, a plot, a graph, a sequence, a
 * meter, a timeline, a formula, a list of steps, a map from above, a row of
 * cells, a compass rose, arrows to one scale, a runway, and the buttons that
 * step through something, a number line, fraction strips and a distribution.
 * Local tools also own their interaction, including their input and results.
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
    | 'steps'
    | 'map'
    | 'cells'
    | 'compass'
    | 'vectors'
    | 'runway'
    | 'player'
    | 'numberline'
    | 'strip'
    | 'distribution'
    | 'lineage'
    | 'equation'
    | 'traces'
    | 'edits'
    | 'regions'
    | 'slice'
    | 'solid'
    | 'frames'
    | 'counterexample'
    | 'unicode'
    | 'motion'
    | 'balance';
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
  /**
   * The person can change it. A `compass`: turn its first needle, which sends
   * `viewChart(i, 0, n)` for step `n` from north. A `player`: go to another step,
   * which sends `viewChart(i, 0, step)`.
   */
  change?: true;
  /** A grid: how many columns it has. `cells`: how many cells make a line. */
  columns?: number;
  points?: [number, number][];
  /** A `time` holds a time of day in `value`, `min` and `max`: whole minutes after midnight, 0 to 1439. Its `step` is in minutes. */
  type?: 'range' | 'number' | 'checkbox' | 'text' | 'time';
  min?: number;
  max?: number;
  /**
   * How far a control goes at a time. A `compass`: the degrees its needle
   * turns by. `vectors`: the degrees the head of its first arrow turns by. A
   * `map`: how far one step of the range of its aircraft is. A `runway`: how
   * far its aircraft moves. A `player`: the step it is at, from 0.
   */
  step?: number;
  /** A number control's value, or the position of the option a select or a choice has. */
  value?: number;
  /** What a control or a draggable shape says for its value, such as "$6.40". */
  display?: string;
  options?: string[];
  /** A chart of bars or of lines. A `meter`: a straight scale, an arc, or parts side by side. */
  kind?: 'bar' | 'line' | 'dial' | 'stack' | 'histogram' | 'box';
  /** `distribution`: raw observations. A histogram also gives the first left edge and bin width. */
  samples?: number[];
  /** Stable identity across table updates. Marks still travel by current position. */
  rowKeys?: string[];
  /** Initial data only. Local edits and host evidence never enter a frame. */
  records?: [string, number][];
  matches?: [string, string][];
  original?: string;
  /** Piecewise-linear samples in seconds, paired with meters or meters per second. */
  mode?: 'position' | 'velocity';
  attempt?: string;
  offset?: number;
  /** Convex hull of these points. A row of the optional affine matrix acts on [x,y,z,1]. */
  vertices?: [number, number, number][];
  matrix?: [number, number, number, number][];
  /** Intersect the transformed hull with ax + by + cz = d. */
  plane?: [a: number, b: number, c: number, d: number];
  /** Outermost caller first. Line numbers start at one, frame positions at zero. */
  calls?: [name: string, line: number, locals: [string, string | number | boolean | null][]][];
  before?: string | TraceField[];
  after?: string | TraceField[];
  source?: string;
  changes?: [string, string, number?][];
  boxes?: [string, number, number, number, number][];
  terms?: [string, number, number][];
  /** A balance controlled by its answer solves this named term and omits its own selector. */
  solveFor?: string;
  operation?: 'take' | 'drop';
  /** Initial record visibility in a bounded search, A for archived and V for visible. */
  sample?: string;
  binWidth?: number;
  binStart?: number;
  unit?: string;
  /** A chart's categories. Each series has one value for each. */
  labels?: string[];
  series?: [string, number[]][];
  /**
   * What to point out. A chart: the position of the category. `tokens`,
   * `sequence`, `formula` and `steps`: the position of one part, message,
   * line or step, from 0. `timeline`: a position on its axis. `plot`: an x.
   * `code`: the places of its lines, from 1. `cells`: the cells to point out,
   * counted through all rows from 0, in order. `runway`: where the aircraft
   * is, from the near end of the pavement. `compass`: the end of a runway,
   * counted from 0 through its strips, two for each.
   */
  mark?: number | number[];
  /**
   * The positions of the rows of a table to point out, in their order. A
   * `meter`: named places on its scale. A `runway`: named places along it,
   * from the near end.
   */
  marks?: number[] | [at: number, text: string, paint?: Paint][];
  /**
   * The person can slide along the chart to move the mark, or press a row of
   * the table. Either sends `viewChart(i, 0, position)`. So does a part of
   * `tokens`, a message of a `sequence` and a step of `steps` that has it.
   * A `runway`: the person can move the aircraft, which sends
   * `viewChart(i, 0, n)` for step `n`. Steps count from where its distances do, the near end
   * is step 0 and the far end the last.
   */
  scrub?: true;
  /** What the values of the first series add up to, whichever the person moves. */
  total?: number;
  /** A table's column names. Each row has one cell for each. */
  head?: string[];
  /**
   * The rows of a table, or those of facts: a name and a value each.
   * `cells`: each row with its name, which is `''` for none, and its cells.
   */
  rows?: string[][] | [name: string, cells: Cell[]][];
  /**
   * The cells of a table that say what they mean: the row, the column and
   * `good`, `warn`, `bad` or `info`, row by row.
   */
  tones?: [row: number, column: number, tone: 'good' | 'warn' | 'bad' | 'info'][];
  /** The positions of the columns of a table that stand out, in their order. */
  strong?: number[];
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
  /** A rectangle, circle or ellipse drawn only with its stroke. Omitted fill otherwise defaults to ink. */
  outline?: true;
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
  /** The words of a text are code: one width for each letter, and every space kept. */
  code?: true;
  /**
   * The angles of a sector or an arc in degrees, clockwise from the top. An
   * arc with `to` below `from` goes the other way. A `runway` with
   * `'threshold'`: the reader counts its distances from the displaced
   * threshold. The item has them from the near end all the same.
   */
  from?: number | 'threshold';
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
   * is typed on each. `plot`: up to 12 lines of up to 256 points each, with
   * 1,536 points in total. A point whose y is null is a gap in its line.
   */
  lines?: string[] | PlotSeries<number | null>[];
  /**
   * `tokens`: each piece of the string, what it means, and a color. A piece
   * without a meaning is a separator. `meter` of kind `stack`: each part by
   * name, its amount, and a color. `vectors` with `resolve`: what the first
   * arrow comes to along that bearing and across it, in words. `compass`: the
   * first wind at each end of its strips, in their order: how much of it is
   * against one who lands there, below zero from behind, and how much is from
   * the right, below zero from the left, and where the wind has gusts that
   * part of a gust.
   */
  parts?:
    | [text: string, meaning: string, paint?: Paint][]
    | [name: string, amount: number, paint?: Paint][]
    | [along: string, across: string]
    | [end: string, head: number, cross: number, gust?: number][];
  /** `compass`: the most crosswind, in `unit`. Each end is marked as within it or over it, in the gusts where there are any. */
  limit?: number;
  /** `code`: as the answer calls it, such as `py` or `bash`. */
  language?: string;
  /** `code`: the places of the lines that are new, and of those that are gone, from 1. */
  add?: number[];
  remove?: number[];
  /** `code`: short explanations following the numbered source lines. */
  notes?: [line: number, explanation: string][];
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
  /** `plot`: the ticks of an axis where the answer chose them, in order: an amount, or one with the words to write there. */
  xTicks?: (number | [at: number, text: string])[];
  yTicks?: (number | [at: number, text: string])[];
  /** `plot`: where its axes begin and end. On a log axis both are above zero. */
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  logX?: true;
  logY?: true;
  /**
   * `plot`: where a mark with `scrub` goes: its first place, its last, and
   * the steps between. They are evenly apart, or with a `step` on the whole
   * numbers of it between the two ends. It sends `viewChart(i, 0, n)` for
   * step `n`.
   */
  slide?: [from: number, to: number, steps: number, step?: number];
  /**
   * `plot`: where a handle with `drag` goes, as for the mark: across, then
   * up. It sends `viewChart(i, 1, nx + 10000 * ny)` for step `nx` across and
   * `ny` up. A step of 0 is none.
   */
  grid?:
    | [fromX: number, toX: number, stepsX: number, fromY: number, toY: number, stepsY: number]
    | [fromX: number, toX: number, stepsX: number, fromY: number, toY: number, stepsY: number, stepX: number, stepY: number];
  /** `graph`: the words of each node, and its color or `''`. */
  nodes?: [text: string, paint: Paint | ''][];
  /** `graph`: lines between nodes by their positions, and what each says. */
  edges?: [from: number, to: number, text: string][];
  layout?: 'tree' | 'flow' | 'ring' | 'line' | 'stack';
  /** `graph`: its lines have no direction. */
  directed?: false;
  /** `graph`: the positions of the nodes to point out, in the order of a path. With `press`, a node sends `viewChart(i, 0, position)`. */
  marked?: number[];
  /** `sequence`: who takes part, side by side. */
  actors?: string[];
  /** `sequence`: who sends to whom, by position, the words, and `reply`, `note` or `''` for a call. */
  messages?: [from: number, to: number, text: string, kind: '' | 'reply' | 'note'][];
  /** `meter`: colored stretches of its scale, in order. */
  zones?: [from: number, to: number, paint: Paint][];
  /** `timeline`: positions are minutes after midnight, seconds, minutes or hours as its unit says, or days from 1970-01-01. */
  format?: 'clock' | 'duration' | 'date';
  /**
   * `timeline`: what lasts from one position to another. One that ends where
   * it starts is a moment. `cells`: a bracket over the cells `from` to `to` of
   * a row, both included. `runway`: a distance as a bar, from the near end.
   */
  spans?:
    | [name: string, from: number, to: number, paint: Paint, detail?: string][]
    | [row: number, from: number, to: number, name: string, paint?: Paint][]
    | [from: number, to: number, name: string, paint: Paint][];
  /** `timeline` and `numberline`: positions the answer named on its axis. */
  ticks?: [at: number, text?: string][];
  /** `numberline`: left and right ends, with brackets for included ends. */
  interval?: [low: number, high: number, ends: '[]' | '[)' | '(]' | '()'];
  /** `strip`: up to 24 rows measured in the same whole. */
  fractions?: [name: string, numerator: number, denominator: number][];
  /** `steps`: each step, and a second line for it, which is `''` for none. */
  items?: [text: string, detail: string][];
  /** `steps`: which of them are done. With `change`, a tick sends `viewChart(i, position, 1)` and clearing it `viewChart(i, position, 0)`. */
  done?: boolean[];
  /**
   * `map`: what is where, seen from above with north up. A place is east and
   * north of the origin in the unit of the map, and an aircraft can have a
   * heading. Every bearing of these tags is in degrees clockwise from north.
   */
  places?: [name: string, x: number, y: number, kind: 'airport' | 'vor' | 'fix' | 'aircraft' | 'point' | 'tower', heading?: number][];
  /** `map`: lines through 2 to 128 points, with an arrowhead at the end. A point with a third number is the end of an arc that turns that many degrees, to the right above zero. */
  tracks?: [label: string, path: ([x: number, y: number] | [x: number, y: number, sweep: number])[], style: 'solid' | 'dash' | 'ghost', paint?: Paint][];
  /** `map`: whole circles around a point. */
  rings?: [x: number, y: number, radius: number, label: string, paint?: Paint][];
  /** `map`: open arcs around a point, from one bearing to another. */
  arcs?: [x: number, y: number, radius: number, from: number, to: number, label: string, paint?: Paint][];
  /** `map`: lines from a point on a bearing. */
  rays?: [x: number, y: number, bearing: number, length: number, label: string, paint?: Paint][];
  /**
   * `map`: shaded wedges around a point, clockwise from one bearing to
   * another. `compass`: a part of the rose, clockwise from one bearing to
   * another, which is above the first and can be past 360, with its words
   * and its color or `''`.
   */
  sectors?:
    | [x: number, y: number, radius: number, from: number, to: number, label: string, paint?: Paint][]
    | [from: number, to: number, text: string, paint: Paint | ''][];
  /** `map`: where a runway is, its heading, its length, which is 0 where that is not known, and its number. */
  runways?: [x: number, y: number, heading: number, length: number, number: string][];
  /** `map`: where the wind blows from, how fast, and the unit of that. */
  wind?: [from: number, speed: number, unit: string];
  /**
   * `map` and `compass`: words for a wind that a bearing and a speed do not
   * say in full. On a map they are in place of the words for `wind`. A wind
   * with no direction, such as a variable one, has only these.
   */
  windNote?: string;
  /** `map`: how far across the view is, and its middle. Without them it holds everything. */
  span?: number;
  center?: [x: number, y: number];
  /**
   * `map`: the place the reader can move where it has `drag`, by its position
   * in `places`. It sends `viewChart(i, 1, bearing + 10000 * n)` for a bearing
   * from the origin in whole degrees and a range of `n` steps.
   */
  move?: number;
  /** `cells`: the number over the first cell, or a name for each cell of a row. */
  index?: number | string[];
  /** `cells`: the numbers count down from `index`, as the bits of a number do. */
  reverse?: true;
  /** `cells`: a small gap after every so many cells. */
  group?: number;
  /** `cells`: the last cell is followed by the first, so a span may run around the end. */
  ring?: true;
  /** `cells`: an arrow under a cell with its name. One place before a row or past it is the edge there. */
  pointers?: [row: number, at: number, name: string, paint?: Paint][];
  /** `cells`: the cells to draw faint and those to draw hatched, counted as `mark` counts them. With `press`, a cell sends `viewChart(i, 0, place)`, counted the same way. */
  dim?: number[];
  hatch?: number[];
  /** `compass`: the bearing at the top, which is 0 for north. */
  up?: number;
  /** `compass`: each needle by its bearing, with its words, its color and how its line is drawn. The reader turns the first where it has `change`. */
  needles?: [bearing: number, text: string, paint: Paint, style: 'solid' | 'dash' | 'ghost'][];
  /**
   * `compass`: the angle between the first two needles is marked. `plot`: a
   * bracket at the mark, from one line to another, with the second less the
   * first in its name. Each is a place in `lines` or, counted on after the
   * last of them, in `rules`.
   */
  gap?: true | [from: number, to: number, name: string];
  /** `compass`: where each wind blows from, and the words for it. */
  winds?: [from: number, text: string][];
  /** `compass`: runways by heading, with the number at each end. */
  strips?: [heading: number, name: string, other: string][];
  /**
   * `vectors`: each arrow by name, its bearing and its length. One that says
   * where a thing comes from, as a wind does, is drawn the other way. With
   * `drag`, the head of the first sends `viewChart(i, 1, nx + 10000 * ny)`
   * for step `nx` round, of `step` degrees, and step `ny` out, of `lengthStep`.
   */
  arrows?: [name: string, bearing: number, length: number, paint: Paint, sense: 'to' | 'from'][];
  /** `vectors`: the arrows are tail to head, and this is what they add up to, in words. */
  sum?: string;
  /** `vectors`: the bearing its first arrow is split along and across. */
  resolve?: number;
  /** `vectors`: the angle that is marked, in whole degrees: between the first arrow and the sum, or else the second arrow. */
  angle?: number;
  /** `vectors`: up is not north, as for forces. */
  north?: false;
  /** `vectors`: how much longer one step makes its first arrow. */
  lengthStep?: number;
  /** `runway`: the number at each end. */
  ends?: [near: string, far: string];
  /** `runway`: how long its pavement is, in its unit. Every other distance of a runway is from the near end of that. */
  length?: number;
  /** `runway`: what is left after the last span is said, and with `margin` whether that is enough. A margin up to 1 is a share of the distance used. */
  remaining?: true;
  margin?: number;
  /** `runway`: how far its landing threshold is from the near end, and how long the stopway and the clearway beyond the far end are. */
  displaced?: number;
  stopway?: number;
  clearway?: number;
  /** `runway`: the condition code of each third, from 0 for nil to 6 for dry. */
  thirds?: [number, number, number];
  /** `runway`: where the line to hold short of crosses. */
  holdShort?: number;
  /** `player`: how many steps there are. */
  count?: number;
  /** `player`: what each step says. */
  captions?: string[];
  /** `player`: the milliseconds each step is shown for while it plays. The page has the clock, which never starts by itself. */
  play?: number;
  /** `player`: after the last step comes the first. */
  loop?: true;
};
/** A cell of `cells`: what it holds, a small line under that, and its color. An empty text is an empty cell. */
type Cell = [text: string, caption?: string, paint?: Paint];
/** A place on the two axes of a plot. */
type Point = [x: number, y: number];
/** A line or a region of a plot: its name, its points and its color. */
type PlotSeries<Y = number> = [name: string, points: [x: number, y: Y][], paint?: Paint];
/** One entry in a frame. Read `type` to distinguish visible content, controls and background operations. */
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
/** A text fragment, compiled program, error or final revision from an Answer UI stream. */
export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'program'; program: Program }
  | { type: 'error'; message: string }
  | { type: 'done'; revision: number };
/** The execution state of an answer, including suspension and restoration when visibility changes. */
export type AnswerUiPhase =
  | 'idle'
  | 'starting'
  | 'active'
  | 'suspending'
  | 'suspended'
  | 'restoring'
  | 'disposed';
/** Install revisions, wait for frames, send input and release the resources of one interactive answer. */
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
/** A set of workers that answers can borrow and return for reuse. */
export interface WorkerPool {
  /** Number of physical workers, including warm idle workers. */
  readonly size: number;
  /** End every remaining lease. A disposed pool cannot be reused. */
  dispose(): void;
}
/** Configure the worker limit, idle lifetime, engine build and size notifications for a pool. */
export interface PoolOptions {
  /** Maximum concurrent workers. Defaults to two. */
  size?: number;
  /** Idle retention in milliseconds, default 10000. */
  idleMs?: number;
  /** Use the experimental 8 MiB build for every worker in this pool. */
  compact?: boolean;
  onSize?: (workers: number) => void;
}
/** Identifies the revision and explains why an edit was rejected or a clock stopped. The answer remains interactive. */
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
/** A terminal failure and the last revision the answer committed before it stopped. */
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
/** Worker and visibility settings for `createAnswerUi`, with callbacks for frames, input rejections, phase changes and failures. */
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
/** The current frame, execution phase and loading status, including any rejected input or error. */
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
