import type { Program, EarlyControl } from './language.js';
export type { Program } from './language.js';

export type Chart = {
  type: 'chart';
  kind: 'bar' | 'line';
  title: string;
  unit: string;
  points: [string, number][];
};
type Paint = 'signal' | 'ink' | 'muted' | 'tint' | 'paper';
export type PointerPhase = 'down' | 'move' | 'up' | 'cancel';
export type ViewItem = {
  tag:
    | 'stack'
    | 'row'
    | 'box'
    | 'grid'
    | 'input'
    | 'polyline'
    | 'polygon'
    | 'button'
    | 'text'
    | 'svg'
    | 'rect'
    | 'circle'
    | 'line';
  depth: number;
  text?: string;
  label?: string;
  press?: true;
  pointer?: true;
  keyboard?: true;
  pressed?: boolean;
  change?: true;
  columns?: number;
  points?: [number, number][];
  type?: 'range' | 'checkbox';
  min?: number;
  max?: number;
  step?: number;
  value?: number;
  checked?: boolean;
  disabled?: boolean;
  size?: 'small' | 'large';
  tone?: Paint;
  fill?: Paint;
  stroke?: Paint;
  x?: number;
  y?: number;
  cx?: number;
  cy?: number;
  r?: number;
  rx?: number;
  width?: number;
  height?: number;
  x1?: number;
  x2?: number;
  y1?: number;
  y2?: number;
  strokeWidth?: number;
};
export type AnswerNode =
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
/** An append-only node index, stable for the lifetime of one answer. */
export type NodeId = number;
/** Treat nodes as immutable. Use the index as the key, including when labels change. */
export interface Frame {
  revision: number;
  nodes: AnswerNode[];
}
export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'program'; program: Program }
  | { type: 'error'; message: string }
  | { type: 'done'; revision: number };
export type AnswerPhase =
  | 'idle'
  | 'starting'
  | 'active'
  | 'suspending'
  | 'suspended'
  | 'restoring'
  | 'disposed';
export interface Answer {
  /** Install the next revision in order. Use only authenticated compiler output. */
  install(program: Program): void;
  /** Wait for onFrame to return for an installed revision. Rejects on disposal. */
  whenFrame(revision: number): Promise<void>;
  /** Zero-based node index. Send 1 for a button, a one-based position for view presses, or viewChange(itemIndex, value) for view inputs. */
  input(index: NodeId, value: number): void;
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
export type InputRejection = { index: NodeId; revision: number } & (
  | { code: 'constraint'; conflictIndex: NodeId }
  | { code: 'stale-input' }
);
export interface AnswerError {
  code:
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
export type AnswerOptions = {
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
  onError: (error: AnswerError) => void;
  /** After onFrame restores a rejected draft. The answer remains interactive. */
  onInputRejected?: (reason: InputRejection) => void;
  onPhase?: (phase: AnswerPhase) => void;
} & (
  | { pool: WorkerPool; compact?: never }
  | { pool?: never; compact?: boolean }
);
